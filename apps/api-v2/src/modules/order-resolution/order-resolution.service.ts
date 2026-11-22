import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { PaymentWriteDatabaseService } from '../../common/database/payment-write-database.service.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { requirePaid } from '../fulfillment/fulfillment-eligibility.js';
import { telegramDeliveryStateSql } from '../fulfillment/telegram-delivery.sql.js';
import { nativeCaptureSql } from '../payments/payment.model.js';
import { verifiedCapturedPaymentSql } from '../refunds/customer-refund.service.js';
import {
  actionInput,
  listInput,
  normalizeEvidence,
  resolutionAction,
  type ActionInput,
  type ResolutionAction,
} from './order-resolution.model.js';

const projection = `SELECT o.id AS order_id,o.public_code,o.product_title_snapshot,o.quantity,o.total_snapshot_vnd,
  o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,o.created_at,o.updated_at,
  p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,COALESCE(r.status,'NONE')) AS order_resolution_state,
  COALESCE(r.status,'NONE') AS refund_status,r.id AS refund_request_id,r.amount_vnd AS refund_amount_vnd,
  r.rejection_reason,r.manual_refund_amount_vnd,r.created_at AS refund_created_at,r.updated_at AS refund_updated_at,r.revision,
  pay.amount_vnd AS captured_amount_vnd,pay.currency AS captured_currency,
  (EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='RUNNING')
    OR EXISTS(SELECT 1 FROM fulfillment_delivery_parts p JOIN fulfillments f ON f.id=p.fulfillment_id
      WHERE f.order_id=o.id AND p.state IN ('SENT','SENDING','SEND_UNKNOWN'))
    OR EXISTS(SELECT 1 FROM delivery_attempts d JOIN fulfillments f ON f.id=d.fulfillment_id
      WHERE f.order_id=o.id AND d.outcome IN ('SENT','UNCERTAIN'))) AS dispatch_conflict,
  (EXISTS(SELECT 1 FROM supplier_purchases sp WHERE sp.order_id=o.id AND sp.state<>'FAILED')
    OR EXISTS(SELECT 1 FROM purchase_attempts a JOIN supplier_purchases sp ON sp.id=a.supplier_purchase_id
      WHERE sp.order_id=o.id AND a.evidence_ciphertext IS NOT NULL)
    OR EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id)) AS supplier_conflict,
  CASE WHEN o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' THEN true ELSE false END AS needs_attention,
  CASE WHEN o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' THEN o.created_at+interval '24 hours' END AS sla_due_at,
  CASE WHEN o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' AND o.created_at+interval '24 hours'<now() THEN true ELSE false END AS sla_overdue,
  false AS refund_verification_available
  FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true`;
const nativeProjection = `SELECT p.id AS order_id,'V2-'||p.order_code AS public_code,
  c.product_title_snapshot,c.quantity,p.amount_vnd AS total_snapshot_vnd,
  p.status AS payment_state,COALESCE(s.state,'NOT_QUEUED') AS purchase_state,
  delivery.state AS fulfillment_state,
  CASE WHEN r.status='PENDING_CONFIRMATION' THEN 'REFUND_PENDING'
       WHEN r.status='REFUNDED' THEN 'REFUNDED' ELSE 'NONE' END AS refund_state,
  p.created_at,r.updated_at,
  CASE WHEN r.status='REJECTED' THEN 'NEEDS_REVIEW' WHEN r.status='REFUNDED' THEN 'REFUNDED'
       ELSE 'REFUND_'||r.status END AS order_resolution_state,
  r.status AS refund_status,r.id AS refund_request_id,r.amount_vnd AS refund_amount_vnd,
  r.rejection_reason,r.manual_refund_amount_vnd,r.created_at AS refund_created_at,
  r.updated_at AS refund_updated_at,r.revision,
  CASE WHEN capture.receipt_hash IS NOT NULL THEN p.amount_vnd END AS captured_amount_vnd,
  CASE WHEN capture.receipt_hash IS NOT NULL THEN p.currency END AS captured_currency,
  COALESCE(s.state='DISPATCHING',false) AS dispatch_conflict,
  COALESCE(s.dispatch_token IS NOT NULL,false) AS supplier_conflict,
  r.status NOT IN ('REJECTED','REFUNDED') AS needs_attention,
  p.created_at+interval '24 hours' AS sla_due_at,
  r.status NOT IN ('REJECTED','REFUNDED') AND p.created_at+interval '24 hours'<now() AS sla_overdue,
  (r.status='PENDING_CONFIRMATION' AND EXISTS(
    SELECT 1 FROM api_v2_refund_verifications v WHERE v.refund_request_id=r.id
      AND v.payment_id=p.id AND v.amount_vnd=r.amount_vnd AND v.currency='VND'
      AND v.evidence_reference=r.evidence_reference AND v.evidence_hash=r.evidence_hash
      AND v.verified_at<=clock_timestamp()
  )) AS refund_verification_available
  ,notice.event AS recovery_notice_event,notice.state AS recovery_notice_state,
   notice.updated_at AS recovery_notice_updated_at
  FROM api_v2_refund_requests r JOIN api_v2_payments p ON p.id=r.payment_id AND p.customer_id=r.customer_id
  JOIN api_v2_checkout_intents c ON c.id=p.checkout_intent_id AND c.customer_id=p.customer_id
  LEFT JOIN ${nativeCaptureSql('p')}
  LEFT JOIN api_v2_supplier_purchases s ON s.payment_id=p.id AND s.customer_id=p.customer_id
  LEFT JOIN api_v2_website_deliveries a ON a.purchase_id=s.id
  LEFT JOIN LATERAL (
    SELECT n.event,n.state,n.updated_at
    FROM api_v2_recovery_notifications n
    WHERE n.aggregate_type='REFUND' AND n.aggregate_id=r.id
    ORDER BY n.updated_at DESC,n.id DESC LIMIT 1
  ) notice ON true
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN s.state='CONFIRMED' AND NOT s.needs_review THEN
        CASE WHEN c.owner_telegram_snapshot IS NULL THEN
          CASE WHEN p.mode='TEST' OR a.state='PUBLISHED' THEN 'DELIVERED'
               WHEN a.state='FAILED' THEN 'DELIVERY_FAILED' ELSE 'NOT_READY' END
          ELSE COALESCE(NULLIF((SELECT ${telegramDeliveryStateSql}
             FROM api_v2_telegram_delivery_parts t WHERE t.purchase_id=s.id),'QUEUED'),'NOT_READY')
        END
      ELSE 'NOT_READY'
    END AS state
  ) delivery`;

function date(value: unknown) {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}
function money(value: unknown) {
  if (value == null) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

@Injectable()
export class OrderResolutionService {
  constructor(
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(AdminWriteDatabaseService) private readonly writer: AdminWriteDatabaseService,
    @Inject(PaymentWriteDatabaseService) private readonly paymentWriter: PaymentWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  private get nativeRefundsEnabled() {
    return this.config.API_V2_PAYMENT_ENABLED && this.config.API_V2_CUSTOMER_REFUNDS_ENABLED;
  }

  list(input: unknown, subject: string) {
    const parsed = listInput.safeParse(input ?? {});
    if (!parsed.success) throw new BadRequestException('INVALID_QUERY');
    const q = parsed.data;
    return this.reader.read(async (db) => {
      await requireMembership(db, subject);
      const values: unknown[] = [];
      const where = ["o.payment_state='PAID'"];
      const nativeWhere: string[] = [];
      if (q.status) {
        values.push(q.status);
        where.push(`COALESCE(r.status,'NONE')=$${values.length}`);
        nativeWhere.push(`r.status=$${values.length}`);
      } else {
        where.push("o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED'");
        nativeWhere.push("delivery.state<>'DELIVERED' AND r.status<>'REFUNDED'");
      }
      if (q.overdue) {
        where.push("o.created_at+interval '24 hours'<now()");
        nativeWhere.push("r.status NOT IN ('REJECTED','REFUNDED') AND p.created_at+interval '24 hours'<now()");
      }
      if (q.channel) {
        values.push(q.channel === 'UNKNOWN' ? null : q.channel);
        where.push(`o.sales_channel IS NOT DISTINCT FROM $${values.length}::text`);
        nativeWhere.push(`(CASE WHEN c.owner_telegram_snapshot IS NOT NULL THEN 'TELEGRAM_QR'
          WHEN EXISTS(SELECT 1 FROM api_v2_website_checkout_tokens k WHERE k.payment_id=p.id)
            THEN 'WEBSITE' END) IS NOT DISTINCT FROM $${values.length}::text`);
      }
      const select = `${projection} WHERE ${where.join(' AND ')}` +
        (this.nativeRefundsEnabled
          ? ` UNION ALL ${nativeProjection} WHERE ${nativeWhere.join(' AND ')}` : '');
      const total = (await db.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM (${select}) resolutions`, values,
      )).rows[0]!.total;
      values.push(q.limit, (q.page - 1) * q.limit);
      const rows = (
        await db.query(
          `SELECT * FROM (${select}) resolutions ORDER BY updated_at DESC,order_id DESC
           LIMIT $${values.length - 1} OFFSET $${values.length}`,
          values,
        )
      ).rows;
      return { items: rows.map((row) => this.dto(row)), page: q.page, limit: q.limit, total };
    });
  }

  detail(id: string, subject: string) {
    if (!z.string().uuid().safeParse(id).success) throw new BadRequestException('INVALID_ID');
    return this.reader.read(async (db) => {
      await requireMembership(db, subject);
      const row = (await db.query(`${projection} WHERE o.id=$1`, [id])).rows[0];
      if (row) return this.dto(row, await this.timeline(db, id));
      if (this.nativeRefundsEnabled) {
        const native = await this.nativeDetail(db, id);
        if (native) return native;
      }
      throw new NotFoundException('ORDER_NOT_FOUND');
    });
  }

  async action(id: string, actionValue: string, body: unknown, subject: string) {
    if (!z.string().uuid().safeParse(id).success) throw new BadRequestException('INVALID_ID');
    const action = resolutionAction.safeParse(actionValue);
    const input = actionInput.safeParse(body);
    if (!action.success) throw new BadRequestException('INVALID_ACTION');
    if (!input.success) throw new UnprocessableEntityException('INVALID_BODY');
    if (action.data === 'REFUNDED') {
      if (this.nativeRefundsEnabled) {
        const native = await this.verifyNativeRefund(id, input.data.revision, subject);
        if (native) return native;
      }
      await this.reader.read((db) => requireOwner(db, subject));
      throw new ConflictException('REFUND_PROVIDER_UNVERIFIED');
    }
    if (this.nativeRefundsEnabled) {
      const native = await this.v2Action(id, action.data, input.data, subject);
      if (native) return native;
    }
    return this.v1Action(id, action.data, input.data, subject);
  }

  private verifyNativeRefund(paymentId: string, revision: number, subject: string) {
    return this.paymentWriter.transaction(async (db) => {
      await requireOwner(db, subject);
      const payment = (await db.query<{ customer_id: string }>(
        'SELECT customer_id FROM api_v2_payments WHERE id=$1 FOR UPDATE', [paymentId],
      )).rows[0];
      if (!payment) return null;
      const refund = (await db.query<{
        id: string;
        status: string;
        revision: number;
        amount_vnd: string;
        evidence_reference: string | null;
        evidence_hash: string | null;
      }>(
        `SELECT id,status,revision,amount_vnd,evidence_reference,evidence_hash
         FROM api_v2_refund_requests WHERE payment_id=$1 FOR UPDATE`, [paymentId],
      )).rows[0];
      if (!refund) throw new NotFoundException('REFUND_REQUEST_NOT_FOUND');
      if (refund.revision !== revision) throw new ConflictException('REVISION_CONFLICT');
      if (refund.status !== 'PENDING_CONFIRMATION')
        throw new ConflictException('REFUND_TRANSITION_CONFLICT');
      await requirePaid(db, paymentId, payment.customer_id);
      if ((await db.query(
        `SELECT 1 FROM api_v2_supplier_purchases WHERE payment_id=$1
         AND (dispatch_token IS NOT NULL OR state NOT IN ('READY','FAILED'))`,
        [paymentId],
      )).rows.length)
        throw new ConflictException('REFUND_SUPPLIER_UNCERTAIN');
      const fact = (await db.query<{ verified_by: string; verified_at: Date }>(
        `SELECT verified_by,verified_at FROM api_v2_refund_verifications
         WHERE refund_request_id=$1 AND payment_id=$2 AND amount_vnd=$3 AND currency='VND'
           AND evidence_reference=$4 AND evidence_hash=$5 AND verified_at<=clock_timestamp()`,
        [refund.id, paymentId, refund.amount_vnd, refund.evidence_reference, refund.evidence_hash],
      )).rows[0];
      if (!fact) throw new UnprocessableEntityException('REFUND_PROVIDER_UNVERIFIED');
      const update = await db.query(
        `UPDATE api_v2_refund_requests SET status='REFUNDED',revision=revision+1,updated_at=now()
         WHERE id=$1 AND revision=$2 AND status='PENDING_CONFIRMATION' RETURNING id`,
        [refund.id, revision],
      );
      if (!update.rows.length) throw new ConflictException('REVISION_CONFLICT');
      const evidence = JSON.stringify({
        paymentId, verifiedBy: fact.verified_by, verifiedAt: fact.verified_at, hash: refund.evidence_hash,
      });
      await db.query(
        `INSERT INTO api_v2_refund_events(refund_request_id,payment_id,action,actor_subject,metadata)
         VALUES($1,$2,'REFUNDED',$3,$4::jsonb)`,
        [refund.id, paymentId, subject, evidence],
      );
      await db.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('API_V2_REFUND_VERIFIED','api_v2_refund_request',$1,$2,$3::jsonb)`,
        [refund.id, subject, evidence],
      );
      const detail = await this.nativeDetail(db, paymentId);
      if (!detail) throw new ConflictException('REFUND_TRANSITION_CONFLICT');
      return detail;
    });
  }

  private v1Action(id: string, action: ResolutionAction, input: ActionInput, subject: string) {
    return this.writer.transaction(async (db) => {
      await requireOwner(db, subject);
      await db.query('SELECT id FROM orders WHERE id=$1 FOR UPDATE', [id]);
      await db.query('SELECT id FROM refund_requests WHERE order_id=$1 FOR UPDATE', [id]);
      const row = (await db.query(`${projection} WHERE o.id=$1`, [id])).rows[0];
      if (!row) throw new NotFoundException();
      if (!row.refund_request_id) throw new ConflictException('REFUND_TRANSITION_CONFLICT');
      if (Number(row.revision) !== input.revision)
        throw new ConflictException('REVISION_CONFLICT');
      this.assertEligible(row, action, input);
      const evidence = normalizeEvidence(input.evidence);
      const next = this.transition(action);
      if (next.status === 'PENDING_CONFIRMATION') {
        if (row.captured_currency !== 'VND' || money(row.captured_amount_vnd) === null ||
            money(row.captured_amount_vnd) !== money(row.refund_amount_vnd))
          throw new ConflictException('PAYMENT_CAPTURE_NOT_VERIFIED');
        await db.query(
          "UPDATE orders SET refund_state='REFUND_PENDING' WHERE id=$1 AND refund_state='NONE'",
          [id],
        );
      }
      if (action === 'RECONCILE') {
        await db.query(
          'UPDATE refund_requests SET revision=revision+1,updated_at=now() WHERE id=$1 AND revision=$2',
          [row.refund_request_id, row.revision],
        );
      } else {
        await db.query(
          `UPDATE refund_requests SET revision=revision+1,status=$2,evidence_reference=COALESCE($3,evidence_reference),evidence_hash=COALESCE($4,evidence_hash),rejection_reason=CASE WHEN $2='REJECTED' THEN $5 ELSE rejection_reason END,manual_refund_amount_vnd=COALESCE($6,manual_refund_amount_vnd),manual_refund_method=COALESCE($7,manual_refund_method),manual_refund_transferred_at=COALESCE($8,manual_refund_transferred_at),manual_refund_notes=COALESCE($9,manual_refund_notes),manual_refund_confirmed=CASE WHEN $6 IS NOT NULL THEN true ELSE manual_refund_confirmed END,updated_at=now() WHERE id=$1 AND revision=$10`,
          [
            row.refund_request_id,
            next.status,
            evidence?.reference ?? null,
            evidence?.hash ?? null,
            input.reason?.trim() ?? null,
            action === 'RECORD_MANUAL_REFUND' ? input.amountVnd : null,
            action === 'RECORD_MANUAL_REFUND' ? input.method : null,
            action === 'RECORD_MANUAL_REFUND' ? new Date(input.transferredAt!) : null,
            action === 'RECORD_MANUAL_REFUND' ? input.reason?.trim() : null,
            row.revision,
          ],
        );
      }
      if (action !== 'RECONCILE')
        await db.query('UPDATE orders SET order_resolution_state=$2 WHERE id=$1', [
          id,
          next.orderState,
        ]);
      await db.query(
        `INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject,metadata) VALUES($1,$2,$3,$4,$5::jsonb)`,
        [
          row.refund_request_id,
          id,
          action,
          subject,
          JSON.stringify({
            ...evidence,
            reason: input.reason?.trim() ?? null,
            source: 'api-v2',
          }),
        ],
      );
      await db.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('API_V2_REFUND_ACTION','refund_request',$1,$2,$3::jsonb)`,
        [row.refund_request_id, subject, JSON.stringify({ action: action, orderId: id })],
      );
      await db.query(
        `INSERT INTO recovery_notifications(order_id,event,reason_code) VALUES($1,$2,$3) ON CONFLICT(order_id,event) DO NOTHING`,
        [id, `P17_REFUND_${action === 'RECONCILE' ? action : next.status}`,
          `REFUND_${action === 'RECONCILE' ? action : next.status}`],
      );
      const updated = (await db.query(`${projection} WHERE o.id=$1`, [id])).rows[0];
      if (!updated) throw new NotFoundException();
      return this.dto(updated, await this.timeline(db, id));
    });
  }

  private v2Action(
    paymentId: string,
    action: ResolutionAction,
    input: ActionInput,
    subject: string,
  ) {
    return this.paymentWriter.transaction(async (db) => {
      await requireOwner(db, subject);
      const payment = (await db.query<{ customer_id: string }>(
        'SELECT customer_id FROM api_v2_payments WHERE id=$1 FOR UPDATE', [paymentId],
      )).rows[0];
      if (!payment) return null;
      const row = (
        await db.query<Record<string, unknown>>(
          `SELECT id,payment_id,revision,status,amount_vnd,evidence_hash,evidence_reference,
                  manual_refund_amount_vnd
           FROM api_v2_refund_requests WHERE payment_id=$1 FOR UPDATE`,
          [paymentId],
        )
      ).rows[0];
      if (!row) throw new ConflictException('REFUND_TRANSITION_CONFLICT');
      if (Number(row.revision) !== input.revision) throw new ConflictException('REVISION_CONFLICT');
      const current = String(row.status);
      const evidence = normalizeEvidence(input.evidence);
      let next = current;
      if (action === 'REVIEW') {
        if (current !== 'REQUESTED') throw new ConflictException('REFUND_TRANSITION_CONFLICT');
        next = 'REVIEW';
      } else if (action === 'RECONCILE') {
        if (current !== 'REVIEW' || !input.reason || !evidence)
          throw new UnprocessableEntityException('REFUND_EVIDENCE_REQUIRED');
      } else if (action === 'PENDING_CONFIRMATION') {
        if (current !== 'REVIEW')
          throw new ConflictException('REFUND_TRANSITION_CONFLICT');
        if (!evidence) throw new UnprocessableEntityException('REFUND_EVIDENCE_REQUIRED');
        next = 'PENDING_CONFIRMATION';
      } else if (action === 'REJECTED') {
        if (!['REQUESTED','REVIEW'].includes(current))
          throw new ConflictException('REFUND_TRANSITION_CONFLICT');
        if (!input.reason || input.reason.length < 3 || !safeText(input.reason))
          throw new UnprocessableEntityException('REFUND_REASON_REQUIRED');
        next = 'REJECTED';
      } else if (action === 'RECORD_MANUAL_REFUND') {
        if (!['REVIEW', 'PENDING_CONFIRMATION'].includes(current))
          throw new ConflictException('REFUND_TRANSITION_CONFLICT');
        if (row.manual_refund_amount_vnd !== null)
          throw new ConflictException('REFUND_EVIDENCE_CONFLICT');
        if (!evidence ||
            input.amountVnd !== Number(row.amount_vnd) || input.method !== 'BANK_TRANSFER' ||
            input.confirmedTransferred !== true || !input.transferredAt ||
            Date.parse(input.transferredAt) > Date.now() || !input.reason || !safeText(input.reason))
          throw new UnprocessableEntityException('REFUND_MANUAL_EVIDENCE_REQUIRED');
        next = 'PENDING_CONFIRMATION';
      } else {
        throw new ConflictException('REFUND_TRANSITION_CONFLICT');
      }
      if (next === 'PENDING_CONFIRMATION') {
        await requirePaid(db, paymentId, payment.customer_id);
        const conflict = await db.query(
          `SELECT 1 FROM api_v2_supplier_purchases p
           WHERE p.payment_id=$1 AND (p.dispatch_token IS NOT NULL OR p.state NOT IN ('READY','FAILED'))`,
          [paymentId],
        );
        if (conflict.rows.length) throw new ConflictException('REFUND_OUTCOME_UNCERTAIN');
      }
      if (input.reason && !safeText(input.reason))
        throw new UnprocessableEntityException('REFUND_REASON_REQUIRED');
      if (next === 'PENDING_CONFIRMATION' && row.evidence_hash && evidence &&
          (row.evidence_hash !== evidence.hash || row.evidence_reference !== evidence.reference))
        throw new ConflictException('REFUND_EVIDENCE_CONFLICT');
      const storedEvidence = next === 'PENDING_CONFIRMATION' ? evidence : undefined;
      const update = await db.query(
        `UPDATE api_v2_refund_requests
         SET revision=revision+1,status=$3,evidence_reference=COALESCE($4,evidence_reference),
             evidence_hash=COALESCE($5,evidence_hash),
             rejection_reason=CASE WHEN $3='REJECTED' THEN $6 ELSE rejection_reason END,
             manual_refund_amount_vnd=COALESCE($7,manual_refund_amount_vnd),
             manual_refund_method=COALESCE($8,manual_refund_method),
             manual_refund_transferred_at=COALESCE($9,manual_refund_transferred_at),
             manual_refund_notes=COALESCE($10,manual_refund_notes),
             manual_refund_confirmed=CASE WHEN $7 IS NOT NULL THEN true ELSE manual_refund_confirmed END,
             updated_at=now()
         WHERE id=$1 AND revision=$2 RETURNING id`,
        [
          row.id,input.revision,next,storedEvidence?.reference ?? null,storedEvidence?.hash ?? null,
          input.reason?.trim() ?? null,action === 'RECORD_MANUAL_REFUND' ? input.amountVnd : null,
          action === 'RECORD_MANUAL_REFUND' ? input.method : null,
          action === 'RECORD_MANUAL_REFUND' ? new Date(input.transferredAt!) : null,
          action === 'RECORD_MANUAL_REFUND' ? input.reason?.trim() : null,
        ],
      );
      if (!update.rows.length) throw new ConflictException('REVISION_CONFLICT');
      await db.query(
        `INSERT INTO api_v2_refund_events(refund_request_id,payment_id,action,actor_subject,metadata)
         VALUES($1,$2,$3,$4,$5::jsonb)`,
        [row.id,row.payment_id,action,subject,JSON.stringify({ ...evidence, reason: input.reason ?? null })],
      );
      await db.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('API_V2_REFUND_ACTION','api_v2_refund_request',$1,$2,$3::jsonb)`,
        [row.id,subject,JSON.stringify({ action, paymentId })],
      );
      const updated = await this.nativeDetail(db, paymentId);
      if (!updated) throw new ConflictException('REFUND_TRANSITION_CONFLICT');
      return updated;
    });
  }

  private async nativeDetail(db: ReadExecutor, paymentId: string) {
    const row = (await db.query(`${nativeProjection} WHERE p.id=$1`, [paymentId])).rows[0];
    if (!row) return null;
    const events = (await db.query(
      `SELECT action,actor_subject,created_at,metadata->>'reason' AS reason,
         metadata->>'hash' AS evidence_hash FROM api_v2_refund_events
       WHERE payment_id=$1 ORDER BY created_at,id`, [paymentId],
    )).rows;
    return this.dto(row, events.map((event) => ({
      action: String(event.action),
      actor: event.actor_subject ? String(event.actor_subject) : null,
      note: event.reason ?? null,
      referenceHash: event.evidence_hash ?? null,
      createdAt: date(event.created_at),
    })));
  }

  private assertEligible(
    row: Record<string, unknown>,
    action: ResolutionAction,
    input: ActionInput,
  ) {
    if (
      row.payment_state !== 'PAID' ||
      row.fulfillment_state === 'DELIVERED' ||
      row.refund_state === 'REFUNDED'
    )
      throw new ConflictException('REFUND_NOT_ELIGIBLE');
    const pendingAction = action === 'PENDING_CONFIRMATION' || action === 'RECORD_MANUAL_REFUND';
    if (pendingAction && (
      ['PURCHASING', 'RECONCILING', 'PURCHASED'].includes(String(row.purchase_state)) ||
      ['DELIVERING', 'DELIVERY_UNCERTAIN'].includes(String(row.fulfillment_state)) ||
      row.supplier_conflict || row.dispatch_conflict
    ))
      throw new ConflictException('REFUND_OUTCOME_UNCERTAIN');
    const status = String(row.refund_status);
    if (action === 'REVIEW' && status !== 'REQUESTED')
      throw new ConflictException('REFUND_TRANSITION_CONFLICT');
    if (action === 'RECONCILE' && status !== 'REVIEW')
      throw new ConflictException('REFUND_TRANSITION_CONFLICT');
    if (
      pendingAction && status !== 'REVIEW' &&
      !(action === 'RECORD_MANUAL_REFUND' && status === 'PENDING_CONFIRMATION' && !row.manual_refund_amount_vnd)
    )
      throw new ConflictException('REFUND_TRANSITION_CONFLICT');
    if (action === 'REJECTED' && !['REQUESTED', 'REVIEW'].includes(status))
      throw new ConflictException('REFUND_TRANSITION_CONFLICT');
    if (row.refund_state !== 'NONE' &&
        !(action === 'RECORD_MANUAL_REFUND' && status === 'PENDING_CONFIRMATION' &&
          row.refund_state === 'REFUND_PENDING'))
      throw new ConflictException('REFUND_OUTCOME_UNCERTAIN');
    if (action === 'RECONCILE' && (!input.reason || !safeText(input.reason) || !input.evidence))
      throw new UnprocessableEntityException('REFUND_EVIDENCE_REQUIRED');
    if (['PENDING_CONFIRMATION', 'RECORD_MANUAL_REFUND'].includes(action) && !input.evidence)
      throw new UnprocessableEntityException('REFUND_EVIDENCE_REQUIRED');
    if (
      action === 'REJECTED' &&
      (!input.reason || input.reason.length < 3 || !safeText(input.reason))
    )
      throw new UnprocessableEntityException('REFUND_REASON_REQUIRED');
    if (
      action === 'RECORD_MANUAL_REFUND' &&
      (!input.amountVnd ||
        input.amountVnd !== money(row.refund_amount_vnd) ||
        input.method !== 'BANK_TRANSFER' ||
        input.confirmedTransferred !== true ||
        !input.transferredAt ||
        Date.parse(input.transferredAt) > Date.now() ||
        !input.reason || !safeText(input.reason))
    )
      throw new UnprocessableEntityException('REFUND_MANUAL_EVIDENCE_REQUIRED');
  }
  private transition(action: ResolutionAction) {
    return action === 'REVIEW'
      ? { status: 'REVIEW', orderState: 'REFUND_REVIEW' }
      : action === 'PENDING_CONFIRMATION' || action === 'RECORD_MANUAL_REFUND'
        ? { status: 'PENDING_CONFIRMATION', orderState: 'REFUND_PENDING_CONFIRMATION' }
        : action === 'REJECTED'
          ? { status: 'REJECTED', orderState: 'NEEDS_REVIEW' }
          : { status: 'REVIEW', orderState: 'NEEDS_REVIEW' };
  }
  private async timeline(db: ReadExecutor, id: string) {
    return (
      await db.query(
        `SELECT action,actor_subject,created_at,metadata->>'reason' AS reason,metadata->>'hash' AS evidence_hash FROM refund_request_events WHERE order_id=$1 ORDER BY created_at,id`,
        [id],
      )
    ).rows.map((event) => ({
      action: String(event.action),
      actor: event.actor_subject ? String(event.actor_subject) : null,
      note: event.reason ?? null,
      referenceHash: event.evidence_hash ?? null,
      createdAt: date(event.created_at),
    }));
  }
  private dto(row: Record<string, unknown>, timeline: unknown[] = []) {
    const refundStatus = String(row.refund_status ?? 'NONE');
    const paymentState = String(row.payment_state);
    const fulfillmentState = String(row.fulfillment_state);
    const refundState = String(row.refund_state);
    const capturedAmount = money(row.captured_amount_vnd);
    const refundAmount = money(row.refund_amount_vnd);
    const supplierUncertain = Boolean(row.supplier_conflict) ||
      ['PURCHASING', 'RECONCILING', 'PURCHASED'].includes(String(row.purchase_state));
    const dispatchConflict = Boolean(row.dispatch_conflict) ||
      ['DELIVERING', 'DELIVERY_UNCERTAIN', 'DELIVERED'].includes(fulfillmentState);
    const canReview = refundStatus === 'REQUESTED' && paymentState === 'PAID' &&
      fulfillmentState !== 'DELIVERED' && refundState === 'NONE';
    const canRecordRefund = refundStatus === 'REVIEW' && paymentState === 'PAID' &&
      refundState === 'NONE' && capturedAmount !== null && capturedAmount === refundAmount &&
      !supplierUncertain && !dispatchConflict;
    const canVerifyRefund = refundStatus === 'PENDING_CONFIRMATION' &&
      refundState === 'REFUND_PENDING' && Boolean(row.refund_verification_available);
    const canRecordManual = canRecordRefund ||
      (refundStatus === 'PENDING_CONFIRMATION' && refundState === 'REFUND_PENDING' &&
        !row.manual_refund_amount_vnd && paymentState === 'PAID' && !supplierUncertain &&
        !dispatchConflict && capturedAmount !== null && capturedAmount === refundAmount);
    const capability = (
      enabled: boolean,
      reason: string,
      requiredFields: string[] = [],
      requiresConfirmation = false,
    ) => ({
      enabled,
      reason: enabled ? null : reason,
      requiredFields: ['revision', ...requiredFields],
      requiresConfirmation,
    });
    const refundActions = {
      REVIEW: capability(canReview, 'REFUND_REVIEW_NOT_AVAILABLE'),
      RECONCILE: capability(
        refundStatus === 'REVIEW' && paymentState === 'PAID' && refundState === 'NONE' &&
          fulfillmentState !== 'DELIVERED',
        'REFUND_NOT_ELIGIBLE', ['reason', 'reference', 'hash'],
      ),
      PENDING_CONFIRMATION: capability(
        canRecordRefund, supplierUncertain ? 'REFUND_SUPPLIER_UNCERTAIN' : 'REFUND_NOT_ELIGIBLE',
        ['reference', 'hash'],
      ),
      RECORD_MANUAL_REFUND: capability(
        canRecordManual, supplierUncertain ? 'REFUND_SUPPLIER_UNCERTAIN' : 'REFUND_NOT_ELIGIBLE',
        ['amountVnd', 'method', 'transferredAt', 'reference', 'hash', 'reason', 'confirmedTransferred'],
        true,
      ),
      REFUNDED: capability(
        canVerifyRefund, row.refund_verification_available ? 'REFUND_NOT_ELIGIBLE' : 'REFUND_PROVIDER_UNVERIFIED',
        [], true,
      ),
      REJECTED: capability(
        ['REQUESTED', 'REVIEW'].includes(refundStatus) && refundState === 'NONE' &&
          paymentState === 'PAID' && fulfillmentState !== 'DELIVERED',
        'REFUND_REJECT_NOT_AVAILABLE', ['reason'], true,
      ),
    };
    return {
      orderId: String(row.order_id),
      publicCode: String(row.public_code),
      productTitle: row.product_title_snapshot == null ? null : String(row.product_title_snapshot),
      quantity: Number(row.quantity),
      amountVnd: money(row.total_snapshot_vnd),
      currency: 'VND',
      capturedAmountVnd: capturedAmount,
      capturedCurrency: row.captured_currency === 'VND' ? 'VND' : null,
      paymentState: String(row.payment_state),
      purchaseState: String(row.purchase_state),
      fulfillmentState: String(row.fulfillment_state),
      refundState: String(row.refund_state),
      resolutionState:
        row.order_resolution_state == null ? null : String(row.order_resolution_state),
      refundRequest: row.refund_request_id
        ? {
            id: String(row.refund_request_id),
            status: row.refund_status,
            amountVnd: money(row.refund_amount_vnd),
            rejectionReason: row.rejection_reason ?? null,
            createdAt: date(row.refund_created_at),
            updatedAt: date(row.refund_updated_at),
          }
        : null,
      needsAttention: Boolean(row.needs_attention),
      canRequestRefund: false,
      canReview,
      canRecordRefund,
      canVerifyRefund,
      refundActions,
      nextStep: refundStatus === 'REQUESTED' ? 'REVIEW'
        : refundStatus === 'REVIEW' ? (supplierUncertain ? 'RECONCILE_SUPPLIER' : 'RECORD_MANUAL_REFUND')
          : refundStatus === 'PENDING_CONFIRMATION'
            ? (canVerifyRefund ? 'VERIFY_REFUND' : 'WAIT_PROVIDER_VERIFICATION') : null,
      revision: row.revision == null ? null : Number(row.revision),
      lastUpdatedAt: date(row.updated_at ?? row.last_updated_at) ?? new Date().toISOString(),
      recoveryNotice: row.recovery_notice_event
        ? {
            event: String(row.recovery_notice_event),
            state: String(row.recovery_notice_state),
            updatedAt: date(row.recovery_notice_updated_at),
          }
        : null,
      supplierEvidenceRedacted: null,
      stockFreshness: null,
      canRetryDelivery: false,
      allowedActions: { canRetryDelivery: false, canManualReview: false },
      slaDueAt: date(row.sla_due_at),
      slaOverdue: Boolean(row.sla_overdue),
      timeline,
      refundEvidence: {
        manualTransferRecorded: Boolean(row.manual_refund_amount_vnd),
        providerVerificationAvailable: Boolean(row.refund_verification_available),
        supplierLookupSupported: false,
      },
    };
  }
}

function safeText(value: string) {
  return (
    ![...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    !/[<>]/.test(value)
  );
}
