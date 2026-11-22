import { randomUUID } from 'node:crypto';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import {
  customerId,
  parse,
  productSnapshot,
  heldQuantity,
  type CheckoutProduct,
  type CheckoutCustomer,
} from '../checkout/checkout.model.js';
import { checkoutProductSql } from '../checkout/checkout-product.sql.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import {
  bindingSchema,
  empty,
  gate,
  dto,
  audit,
  outbox,
  type PurchaseRow,
} from './fulfillment.model.js';
import { FulfillmentCapabilities } from './fulfillment-registry.js';
import { refundBlocksFulfillment, requirePaid } from './fulfillment-eligibility.js';
import { assertFunding, releaseUndispatchedFunding, reserveFunding } from './supplier-funding.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import { telegramDeliveryStateSql } from './telegram-delivery.sql.js';
import { requireLiveSupplier } from './live-supplier-approval.js';
import { readPurchaseInputs, validateCheckoutPurchaseInputs } from '../checkout/checkout-purchase-inputs.js';

const telegramDeliveryState = `(SELECT ${telegramDeliveryStateSql}
  FROM api_v2_telegram_delivery_parts t WHERE t.purchase_id=p.id)`;
const hasPublishedDelivery = `EXISTS(
    SELECT 1 FROM api_v2_delivery_records d JOIN api_v2_payments v ON v.id=p.payment_id
    JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id
    WHERE d.purchase_id=p.id AND d.state='SEALED' AND d.event_key=p.confirmed_event_key
      AND (v.mode='TEST' OR CASE WHEN q.owner_telegram_snapshot IS NULL THEN EXISTS(
        SELECT 1 FROM api_v2_website_deliveries a WHERE a.purchase_id=p.id AND a.delivery_id=d.id
          AND a.state='PUBLISHED'
      ) ELSE 'DELIVERED'=${telegramDeliveryState} END))`;
const websiteDeliveryState = '(SELECT a.state FROM api_v2_website_deliveries a WHERE a.purchase_id=p.id)';

@Injectable()
export class FulfillmentV2Service {
  constructor(
    @Inject(FulfillmentWriteDatabaseService)
    private readonly writer: FulfillmentWriteDatabaseService,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(FulfillmentCapabilities) private readonly capabilities: FulfillmentCapabilities,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  reserve(paymentId: string, body: unknown, subject: string) {
    parse(empty, body);
    return this.writer.transaction(async (db) => {
      const owner = await customerId(db, subject);
      return this.reservePaid(db, paymentId, owner, subject);
    });
  }

  reserveCaptured(paymentId: string, owner: string) {
    return this.writer.transaction((db) => this.reservePaid(db, paymentId, owner, null));
  }

  private async reservePaid(
    db: ReadExecutor, paymentId: string, owner: string, subject: string | null,
  ) {
    await gate(db);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      'v2-purchase:' + paymentId,
    ]);
    const payment = (
      await db.query<{ checkout_intent_id: string; mode: string; created_at: Date }>(
        `SELECT checkout_intent_id,mode,created_at FROM api_v2_payments
         WHERE id=$1 AND customer_id=$2 FOR SHARE`,
        [paymentId, owner],
      )
    ).rows[0];
    if (!payment) throw new NotFoundException();
    await requirePaid(db, paymentId, owner);
    if (await refundBlocksFulfillment(db, paymentId))
      throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    const existing = (
      await db.query<PurchaseRow>('SELECT * FROM api_v2_supplier_purchases WHERE payment_id=$1', [
        paymentId,
      ])
    ).rows[0];
    if (existing) return dto(existing, false, this.dispatchEnabled);
    const intent = (
      await db.query<{
        supplier_binding_snapshot: unknown;
        quantity: number;
        store_product_id: string;
      }>(
        'SELECT supplier_binding_snapshot,quantity,store_product_id FROM api_v2_checkout_intents WHERE id=$1 AND customer_id=$2',
        [payment.checkout_intent_id, owner],
      )
    ).rows[0];
    if (!intent) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    const parsed = bindingSchema.safeParse(intent.supplier_binding_snapshot);
    if (!parsed.success)
      throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    const binding = parsed.data;
    validateCheckoutPurchaseInputs(this.config, binding, intent.quantity,
      await readPurchaseInputs(db, this.config, payment.checkout_intent_id, owner));
    this.capabilities.require(binding.supplierId);
    await gate(db, binding.supplierId);
    const credentialFingerprint = payment.mode === 'LIVE'
      ? await requireLiveSupplier(db, this.config, binding.supplierId, payment.created_at)
      : null;
    const cost = binding.costPriceVnd * intent.quantity;
    if (!Number.isSafeInteger(cost)) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    await db.query('SELECT id FROM store_products WHERE id=$1 FOR SHARE', [intent.store_product_id]);
    const balanceCheckedAt = this.config.API_V2_FUNDING_GATE_ENABLED
      ? await assertFunding(db, binding.supplierId, cost, {
          maxAgeSeconds: this.config.API_V2_STOCK_MAX_AGE_SECONDS,
          bufferVnd: this.config.API_V2_FUNDING_BUFFER_VND,
          credentialFingerprint,
        })
      : null;
    const product = (
      await db.query<CheckoutProduct>(checkoutProductSql, [
        intent.store_product_id,
        Math.min(60, this.config.API_V2_STOCK_MAX_AGE_SECONDS),
      ])
    ).rows[0];
    if (!product) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    const held = await heldQuantity(db, intent.store_product_id, payment.checkout_intent_id);
    const current = productSnapshot(product, intent.quantity, held);
    const same = (
      await db.query<{ same: boolean }>('SELECT $1::jsonb=$2::jsonb AS same', [
        JSON.stringify(current.binding),
        JSON.stringify(binding),
      ])
    ).rows[0];
    if (!same?.same) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    const id = randomUUID();
    const row = (
      await db.query<PurchaseRow>(
        `INSERT INTO api_v2_supplier_purchases
         (id,payment_id,checkout_intent_id,customer_id,supplier_id,operation_key,quantity,unit_cost_vnd,total_cost_vnd,source_snapshot)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) RETURNING *`,
        [
          id,
          paymentId,
          payment.checkout_intent_id,
          owner,
          binding.supplierId,
          'purchase:v2:' + paymentId,
          intent.quantity,
          binding.costPriceVnd,
          cost,
          JSON.stringify(binding),
        ],
      )
    ).rows[0]!;
    if (balanceCheckedAt)
      await reserveFunding(db, row.id, binding.supplierId, cost, balanceCheckedAt);
    await outbox(db, id, 'DISPATCH');
    await audit(db, id, 'API_V2_PURCHASE_RESERVED', subject);
    return dto(row, false, this.dispatchEnabled);
  }

  private get dispatchEnabled() {
    return this.config.API_V2_FULFILLMENT_SANDBOX_ENABLED || this.config.API_V2_FULFILLMENT_LIVE_ENABLED;
  }
  detail(id: string, subject: string, audience: 'CUSTOMER' | 'ADMIN') {
    return this.reader.read(async (db) => {
      const owner = audience === 'CUSTOMER' ? await customerId(db, subject) : null;
      const ownerRole = audience === 'ADMIN' ? await requireMembership(db, subject) : null;
      const row = (
        await db.query<PurchaseRow & { telegram_delivery_state: string | null; website_delivery_state: string | null; has_delivery: boolean; review_reason: string | null; telegram_failed: boolean }>(
          `SELECT p.*, ${telegramDeliveryState} AS telegram_delivery_state,${websiteDeliveryState} AS website_delivery_state,
             ${hasPublishedDelivery} AS has_delivery,
             (SELECT reason FROM api_v2_fulfillment_reviews r WHERE r.purchase_id=p.id ORDER BY r.created_at DESC LIMIT 1) AS review_reason,
             EXISTS(SELECT 1 FROM api_v2_telegram_delivery_parts t WHERE t.purchase_id=p.id AND t.state IN ('FAILED','UNKNOWN')) AS telegram_failed
           FROM api_v2_supplier_purchases p WHERE p.id=$1 AND ($2::uuid IS NULL OR p.customer_id=$2)`,
          [id, owner],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      const purchase = dto(
        row,
        row.state === 'CONFIRMED' && !row.needs_review && row.has_delivery,
        this.dispatchEnabled,
      );
      const state = { telegramDeliveryState: row.telegram_delivery_state, websiteDeliveryState: row.website_delivery_state };
      if (audience === 'CUSTOMER') return { ...purchase, ...state };
      const [parts, events, notice] = await Promise.all([
        db.query(
        `SELECT part_no AS "partNo",part_kind AS "partKind",state,attempts,last_error AS "lastError",
           telegram_message_id::text AS "messageId",updated_at AS "updatedAt"
         FROM api_v2_telegram_delivery_parts WHERE purchase_id=$1 ORDER BY part_no`,
        [id],
        ),
        db.query(
          `SELECT id::text,action AS kind,NULL::text AS previous_state,metadata->>'state' AS next_state,
             COALESCE(metadata->>'reason',metadata->>'failureCode') AS reason_code,
             metadata->>'referenceHash' AS reference_hash,created_at,
             metadata->>'channel' AS delivery_channel,(metadata->>'partNo')::int AS part_no,
             'AUDIT_LOG'::text AS source
           FROM audit_logs WHERE aggregate_type='API_V2_PURCHASE' AND aggregate_id=$1
           ORDER BY created_at,id LIMIT 101`,
          [id],
        ),
        db.query(
          `SELECT state,attempts,sent_at,last_error,telegram_message_id::text AS telegram_message_id
           FROM api_v2_recovery_notifications
           WHERE aggregate_type='PURCHASE' AND aggregate_id=$1
           ORDER BY created_at DESC LIMIT 1`,
          [id],
        ),
      ]);
      const timeline = events.rows.slice(0, 100).map((event) => ({
        id: String(event.id),
        kind: String(event.kind),
        previousState: event.previous_state === null ? null : String(event.previous_state),
        nextState: event.next_state === null ? null : String(event.next_state),
        reasonCode: event.reason_code === null ? null : String(event.reason_code),
        referenceHash: event.reference_hash === null ? null : String(event.reference_hash),
        createdAt: new Date(event.created_at).toISOString(),
        deliveryChannel: event.delivery_channel === 'TELEGRAM' || event.delivery_channel === 'WEBSITE'
          ? event.delivery_channel : 'UNKNOWN',
        attemptNo: null,
        partNo: event.part_no === null ? null : Number(event.part_no),
        source: 'AUDIT_LOG' as const,
      }));
      const recovery = notice.rows[0];
      const safeReasonCode = row.review_reason ??
        (row.website_delivery_state === 'FAILED' ? 'WEBSITE_DELIVERY_FAILED' : null) ??
        (row.telegram_failed ? 'TELEGRAM_DELIVERY_FAILED' : null) ??
        (row.needs_review ? 'PURCHASE_REVIEW_REQUIRED' : null);
      return {
        ...purchase,
        ...state,
        safeReasonCode,
        allowedActions: {
          canRetryDelivery: ownerRole === 'OWNER' && row.state === 'CONFIRMED' && !row.needs_review &&
            (row.website_delivery_state === 'FAILED' || row.telegram_failed),
          canManualReview: ownerRole === 'OWNER' && row.state !== 'CONFIRMED',
        },
        telegramDeliveryParts: parts.rows,
        timeline,
        timelineHasMore: events.rows.length > 100,
        secretsRedacted: true as const,
        recoveryNotification: recovery ? {
          state: String(recovery.state),
          attempts: Number(recovery.attempts),
          sentAt: recovery.sent_at ? new Date(recovery.sent_at).toISOString() : null,
          lastErrorCode: recovery.last_error,
          telegramMessageId: recovery.telegram_message_id,
        } : null,
      };
    });
  }

  deliveryStatus(id: string, subject: CheckoutCustomer, reference: 'PURCHASE' | 'PAYMENT' = 'PURCHASE') {
    return this.reader.read(async (db) => {
      const owner = await customerId(db, subject);
      const row = (
        await db.query<PurchaseRow & { has_delivery: boolean; telegram_delivery_state: string | null; website_delivery_state: string | null }>(
          `SELECT p.*, ${hasPublishedDelivery} AS has_delivery,${telegramDeliveryState} AS telegram_delivery_state,
             ${websiteDeliveryState} AS website_delivery_state
           FROM api_v2_supplier_purchases p
           WHERE ${reference === 'PURCHASE' ? 'p.id' : 'p.payment_id'}=$1 AND p.customer_id=$2
             AND ($3::text IS NULL OR EXISTS(SELECT 1 FROM api_v2_checkout_intents q
               WHERE q.id=p.checkout_intent_id AND q.owner_telegram_snapshot=$3))`,
          [id, owner, typeof subject === 'string' ? null : subject.subject],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      const available = row.state === 'CONFIRMED' && !row.needs_review && row.has_delivery &&
        !(await refundBlocksFulfillment(db, row.payment_id));
      const access = available
        ? 'AVAILABLE'
        : row.needs_review || ['FAILED', 'REVIEW'].includes(row.state) ||
            row.website_delivery_state === 'FAILED' ||
            ['DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(row.telegram_delivery_state ?? '')
          ? 'REVIEW'
          : 'PROCESSING';
      return {
        purchaseId: row.id,
        state: row.state,
        access,
        deliveryFormat: available
          ? this.config.API_V2_FULFILLMENT_SANDBOX_ENABLED ? 'ZIP_V2_SANDBOX' : 'ZIP_V2'
          : null,
        telegramDeliveryState: row.telegram_delivery_state,
        websiteDeliveryState: row.website_delivery_state,
        download: available ? `/api/v2/customer/purchases/${row.id}/download` : null,
      };
    });
  }

  adminList(input: unknown, subject: string, attentionOnly = false) {
    const parsed = z
      .object({
        page: z.coerce.number().int().min(1).max(10000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(25),
        status: z.string().max(32).optional(),
      })
      .strict()
      .safeParse(input ?? {});
    if (!parsed.success) throw new BadRequestException('INVALID_QUERY');
    const q = parsed.data;
    return this.reader.read(async (db) => {
      await requireMembership(db, subject);
      const values: unknown[] = [];
      const where: string[] = [];
      if (attentionOnly) where.push(`(p.needs_review OR p.state IN ('FAILED','REVIEW')
        OR EXISTS(SELECT 1 FROM api_v2_telegram_delivery_parts t
          WHERE t.purchase_id=p.id AND t.state IN ('FAILED','UNKNOWN'))
        OR ${websiteDeliveryState}='FAILED')`);
      if (q.status) {
        values.push(q.status);
        where.push(`p.state=$${values.length}`);
      }
      const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const total = Number(
        (
          await db.query(
            `SELECT count(*)::int AS total FROM api_v2_supplier_purchases p ${filter}`,
            values,
          )
        ).rows[0]?.total ?? 0,
      );
      values.push(q.limit, (q.page - 1) * q.limit);
      const rows = (
        await db.query(
          `SELECT p.id,p.payment_id,p.checkout_intent_id,p.customer_id,p.supplier_id,p.quantity,p.state,
             p.needs_review,p.dispatched_at,p.created_at,p.updated_at,
             ${hasPublishedDelivery} AS delivery_available,
             ${telegramDeliveryState} AS telegram_delivery_state,${websiteDeliveryState} AS website_delivery_state
           FROM api_v2_supplier_purchases p ${filter}
           ORDER BY p.updated_at DESC,p.id DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
          values,
        )
      ).rows;
      return {
        items: rows.map((row) => ({
          ...row,
          id: String(row.id),
          supplierId: String(row.supplier_id),
          quantity: Number(row.quantity),
          needsReview: Boolean(row.needs_review),
          deliveryAvailable: Boolean(row.delivery_available),
          telegramDeliveryState: row.telegram_delivery_state,
          websiteDeliveryState: row.website_delivery_state,
        })),
        page: q.page,
        limit: q.limit,
        total,
      };
    });
  }

  health(subject: string) {
    return this.reader.read(async (db) => {
      await requireMembership(db, subject);
      const runtime = (
        await db.query<{ enabled: boolean; approval_reference: string | null }>(
          'SELECT enabled,approval_reference FROM api_v2_fulfillment_runtime_control WHERE singleton',
        )
      ).rows[0];
      const counts = (
        await db.query<{ state: string; count: string }>(
          'SELECT state,count(*)::text FROM api_v2_supplier_purchases GROUP BY state',
        )
      ).rows;
      return {
        owner: 'API_V2',
        enabled: runtime?.enabled === true && !!runtime.approval_reference,
        dispatch: this.config.API_V2_FULFILLMENT_LIVE_ENABLED ? 'LIVE_GATED'
          : this.config.API_V2_FULFILLMENT_SANDBOX_ENABLED ? 'SANDBOX' : 'BLOCKED',
        byState: Object.fromEntries(counts.map((row) => [row.state, Number(row.count)])),
      };
    });
  }

  metrics(subject: string) {
    return this.reader.read(async (db) => {
      await requireMembership(db, subject);
      const rows = (
        await db.query<{ supplier_id: string; state: string; count: string }>(
          'SELECT supplier_id,state,count(*)::text FROM api_v2_supplier_purchases GROUP BY supplier_id,state ORDER BY supplier_id,state',
        )
      ).rows;
      return {
        owner: 'API_V2',
        items: rows.map((row) => ({
          supplierId: row.supplier_id,
          state: row.state,
          count: Number(row.count),
        })),
      };
    });
  }

  manualReview(id: string, subject: string) {
    return this.writer.transaction(async (db) => {
      await requireOwner(db, subject);
      const row = (
        await db.query<PurchaseRow>(
          'SELECT * FROM api_v2_supplier_purchases WHERE id=$1 FOR UPDATE',
          [id],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      await db.query(
        `UPDATE api_v2_supplier_purchases SET state=CASE WHEN state='CONFIRMED' THEN state ELSE 'REVIEW' END,
         needs_review=true,poll_enabled=false,updated_at=now() WHERE id=$1`,
        [id],
      );
      if (row.state === 'READY') await releaseUndispatchedFunding(db, id);
      await audit(db, id, 'API_V2_PURCHASE_MANUAL_REVIEW', subject);
      await outbox(db, id, 'RECONCILE_REQUIRED', 'manual-review');
      return { id, state: row.state === 'CONFIRMED' ? row.state : 'REVIEW', needsReview: true };
    });
  }
}
