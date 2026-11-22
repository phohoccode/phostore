import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { planArtifactDelivery, planDeliveryParts, type DeliverySnapshot } from '@sumistore/fulfillment';
import { decryptUtf8, encryptUtf8, fulfillmentKey } from '@sumistore/security';
import { parsePurchaseInputs } from '@sumistore/payments';
import { validatePurchaseInputs, type PurchaseRequirements } from '@sumistore/contracts';
import { normalizeCanonicalPurchase, type PurchaseInput } from '@sumistore/sumistore';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { verifiedCapturedPaymentSql } from '../refunds/customer-refund.service.js';
import { fulfillmentKeyring } from './fulfillment-keyring.js';
import { digest, entitlementFingerprints, lockEntitlements } from './fulfillment-verifier.js';
import { NativeSupplierProviderRegistry } from './supplier-providers.js';

type HistoricalPurchase = DeliverySnapshot & {
  id: string;
  job_id: string;
  purchase_id: string;
  attempt_id: string;
  customer_id: string;
  owner_telegram_snapshot: string;
  supplier_id: string;
  supplier_product_id: string;
  partner_ref: string;
  unit_cost: string;
  supplier_order_code: string | null;
  evidence_ciphertext: Buffer | null;
  evidence_nonce: Buffer | null;
  evidence_auth_tag: Buffer | null;
  evidence_key_version: string | null;
  http_status: number | null;
  response_metadata: { evidenceFormat?: string; reason?: string };
  delivery_format: string;
  sales_channel: string;
  supplier_purchase_snapshot: {
    version?: number;
    productType?: string;
    purchaseRequirements?: PurchaseRequirements;
    inputs?: Parameters<typeof decryptUtf8>[0];
  } | null;
};

const source = `SELECT o.id,o.public_code,o.product_title_snapshot,o.quantity,o.total_snapshot_vnd,o.created_at,
  o.delivery_metadata_snapshot,o.delivery_format,o.customer_id,o.owner_telegram_snapshot,o.supplier_id,
  j.id AS job_id,s.id AS purchase_id,a.id AS attempt_id,
  s.supplier_product_id,s.partner_ref,s.unit_price_snapshot_vnd AS unit_cost,s.supplier_order_code,
  o.supplier_purchase_snapshot,o.sales_channel,
  a.evidence_ciphertext,a.evidence_nonce,a.evidence_auth_tag,a.evidence_key_version,a.http_status,a.response_metadata
  FROM orders o JOIN customers c ON c.id=o.customer_id
  JOIN worker_jobs j ON j.aggregate_id=o.id
  JOIN supplier_purchases s ON s.order_id=o.id
  JOIN purchase_attempts a ON a.supplier_purchase_id=s.id
  WHERE o.id=$1 AND j.kind='PURCHASE' AND j.state='RECONCILING' AND j.payload->>'phase'='P08_LIVE'
    AND s.state='RECONCILING' AND a.outcome='UNKNOWN' AND a.dispatch_started_at IS NOT NULL
    AND j.attempts=1 AND s.attempt_count=1 AND a.attempt_no=1
    AND o.payment_state='PAID' AND o.purchase_state='RECONCILING'
    AND o.fulfillment_state='NOT_READY' AND o.refund_state='NONE'
    AND o.payment_mode='LIVE' AND s.mode='LIVE' AND o.payment_currency='VND'
    AND o.owner_telegram_snapshot=s.customer_owner_snapshot
    AND ((o.sales_channel='TELEGRAM_QR' AND o.owner_telegram_snapshot=c.telegram_user_id)
      OR (o.sales_channel='WEBSITE' AND o.owner_telegram_snapshot=
        'web:'||left(encode(sha256(convert_to(o.customer_id::text,'UTF8')),'hex'),48)))
    AND s.supplier_id=o.supplier_id AND s.supplier_product_id=o.supplier_product_snapshot
    AND s.unit_price_snapshot_vnd=o.cost_price_snapshot_vnd AND s.quantity=o.quantity
    AND s.product_title_snapshot=o.product_title_snapshot
    AND NOT EXISTS(SELECT 1 FROM purchase_attempts x WHERE x.supplier_purchase_id=s.id AND x.id<>a.id)
    AND NOT EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM worker_jobs d WHERE d.aggregate_id=o.id AND d.kind='DELIVERY')
    AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations t WHERE t.order_id=o.id)
    AND EXISTS(${verifiedCapturedPaymentSql})`;

@Injectable()
export class HistoricalPurchaseRecoveryService {
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(FulfillmentWriteDatabaseService) private readonly writer: FulfillmentWriteDatabaseService,
    @Inject(NativeSupplierProviderRegistry) private readonly providers: NativeSupplierProviderRegistry,
  ) {}

  async recover(id: string, actor: string, origin: 'ESCROW' | 'SUPPLIER_HISTORY', dryRun: boolean) {
    const candidate = await this.writer.transaction(async (db) => {
      await requireOwner(db, actor);
      return this.find(db, id, false);
    });
    const input = this.purchaseInput(candidate);
    const result = origin === 'ESCROW'
      ? this.escrow(candidate, input)
      : await this.lookup(candidate, input);
    if (result.kind !== 'CONFIRMED') throw new ConflictException('EVIDENCE_NOT_CONFIRMED');
    if (new Set(result.items).size !== result.items.length)
      throw new ConflictException('DUPLICATE_ENTITLEMENT');
    let parts: ReturnType<typeof planArtifactDelivery>;
    try {
      parts = candidate.delivery_format === 'ZIP_V1'
        ? planArtifactDelivery(candidate, result.items, false)
        : planDeliveryParts(candidate.public_code, candidate.product_title_snapshot, result.items);
    } catch {
      throw new ConflictException('DELIVERY_PACKAGING_INVALID');
    }
    const fingerprints = entitlementFingerprints(this.config, result.items);
    const key = this.config.API_V2_FULFILLMENT_EVIDENCE_SECRET;
    if (!key) throw new ConflictException('HISTORY_RECOVERY_UNAVAILABLE');
    const evidenceFingerprint = createHmac('sha256', key)
      .update(JSON.stringify(['historical-purchase-recovery', this.binding(candidate), result.supplierOrderCode, result.items]))
      .digest('hex');
    return this.writer.transaction(async (db) => {
      await requireOwner(db, actor);
      if (!dryRun) await this.requireOwnerCutover(db, candidate, origin, evidenceFingerprint);
      const current = await this.find(db, id, !dryRun);
      if (this.binding(current) !== this.binding(candidate))
        throw new ConflictException('EVIDENCE_RECOVERY_INELIGIBLE');
      if (!dryRun) await lockEntitlements(db, fingerprints);
      const duplicate = await db.query(
        `SELECT 1 FROM fulfillment_entitlement_claims WHERE fingerprint=ANY($1::text[])
         UNION ALL SELECT 1 FROM api_v2_entitlement_claims WHERE fingerprint=ANY($1::text[])
         LIMIT 1`, [fingerprints],
      );
      if (duplicate.rows.length) throw new ConflictException('DUPLICATE_ENTITLEMENT');
      if (!dryRun) await this.commit(db, current, actor, result.supplierOrderCode, result.items, parts, fingerprints);
      return {
        ready: true, publicCode: current.public_code, quantity: result.items.length,
        parts: parts.length, attachments: parts.filter((part) => part.document).length,
        supplierPosts: 0, reconciled: !dryRun, source: origin, evidenceFingerprint,
      };
    });
  }

  private async find(db: ReadExecutor, id: string, lock: boolean) {
    const rows = (await db.query<HistoricalPurchase>(source + (lock ? ' FOR UPDATE OF j,s,a,o NOWAIT' : ''), [id])).rows;
    if (rows.length !== 1) throw new ConflictException('HISTORY_RECOVERY_UNAVAILABLE');
    return rows[0]!;
  }

  private async requireOwnerCutover(db: ReadExecutor, row: HistoricalPurchase, origin: string, fingerprint: string) {
    const permission = await db.query(
      `SELECT 1 FROM api_v2_worker_leases l JOIN fulfillment_runtime_control c ON c.singleton
       WHERE l.singleton AND l.owner='V2'
         AND l.fencing_token IS NOT NULL AND l.lease_until>clock_timestamp()
         AND (c.worker_ready_until IS NULL OR c.worker_ready_until<=clock_timestamp())
         AND EXISTS(SELECT 1 FROM api_v2_historical_purchase_recovery_approvals b
           WHERE b.order_id=$1 AND b.source=$2 AND b.evidence_fingerprint=$3 AND b.expires_at>clock_timestamp())
       FOR SHARE OF l`, [row.id, origin, fingerprint],
    );
    if (!permission.rows.length || this.config.API_V2_WORKER_OWNER !== 'V2' ||
        !this.config.API_V2_WORKER_ENABLED || !this.config.API_V2_FULFILLMENT_LIVE_ENABLED ||
        (row.sales_channel === 'TELEGRAM_QR' && !this.config.API_V2_TELEGRAM_HISTORICAL_RECOVERY_ENABLED))
      throw new ConflictException('HISTORY_RECOVERY_APPROVAL_REQUIRED');
  }

  private binding(row: HistoricalPurchase) {
    return digest(JSON.stringify([
      row.id, row.job_id, row.purchase_id, row.attempt_id, row.supplier_id, row.supplier_product_id,
      row.quantity, row.unit_cost, row.owner_telegram_snapshot, row.customer_id, row.partner_ref,
      row.supplier_order_code, row.public_code, row.product_title_snapshot, row.total_snapshot_vnd,
      row.delivery_metadata_snapshot, row.delivery_format, row.sales_channel, row.http_status, row.response_metadata,
      row.supplier_purchase_snapshot,
      row.evidence_ciphertext?.toString('base64'), row.evidence_nonce?.toString('base64'),
      row.evidence_auth_tag?.toString('base64'), row.evidence_key_version,
    ]));
  }

  private purchaseInput(row: HistoricalPurchase): PurchaseInput {
    const terms = row.supplier_purchase_snapshot;
    const input: PurchaseInput = {
      productId: row.supplier_product_id, quantity: row.quantity,
      unitCostVnd: Number(row.unit_cost), partnerRef: row.partner_ref,
      ...(terms?.productType ? { productType: terms.productType } : {}),
      ...(terms?.purchaseRequirements ? { purchaseRequirements: terms.purchaseRequirements } : {}),
    };
    if (terms?.version !== 2) return input;
    try {
      const envelope = terms.inputs!;
      const { keyring } = fulfillmentKeyring(this.config);
      const raw = JSON.parse(decryptUtf8(envelope, fulfillmentKey(keyring, envelope.keyVersion),
        `checkout-inputs:${row.id}:${row.owner_telegram_snapshot}`));
      const inputs = parsePurchaseInputs(raw);
      const validated = validatePurchaseInputs({
        supplierId: row.supplier_id, externalProductId: row.supplier_product_id, quantity: row.quantity,
        productType: terms.productType, purchaseRequirements: terms.purchaseRequirements,
      }, inputs);
      if (!inputs || !validated.ok) throw new Error('INVALID_INPUT');
      return { ...input, ...validated.inputs };
    } catch {
      throw new ConflictException('PURCHASE_INPUT_SNAPSHOT_INVALID');
    }
  }

  private escrow(row: HistoricalPurchase, input: PurchaseInput) {
    if (!row.evidence_ciphertext || !row.evidence_nonce || !row.evidence_auth_tag ||
        !row.evidence_key_version || !row.http_status)
      throw new ConflictException('EVIDENCE_RECOVERY_UNAVAILABLE');
    let evidence: unknown;
    try {
      const { keyring } = fulfillmentKeyring(this.config);
      evidence = JSON.parse(decryptUtf8({
        ciphertext: row.evidence_ciphertext.toString('base64'),
        nonce: row.evidence_nonce.toString('base64'),
        authTag: row.evidence_auth_tag.toString('base64'),
        keyVersion: row.evidence_key_version,
      }, fulfillmentKey(keyring, row.evidence_key_version), `${row.id}:${row.owner_telegram_snapshot}`));
    } catch {
      throw new ConflictException('EVIDENCE_RECOVERY_INVALID');
    }
    const canonical = row.response_metadata?.evidenceFormat === 'CANONICAL_V1' ||
      (row.response_metadata?.reason === 'DELIVERY_PACKAGING_INVALID' &&
        (evidence as { kind?: unknown } | null)?.kind === 'CONFIRMED');
    const result = canonical ? normalizeCanonicalPurchase(input, evidence)
      : this.providers.normalizeHistorical(row.supplier_id, input, row.http_status, evidence);
    if (result.kind !== 'CONFIRMED' || result.httpStatus !== row.http_status)
      throw new ConflictException('EVIDENCE_NOT_CONFIRMED');
    if ((row.supplier_id !== 'sumistore' || row.supplier_order_code !== null) &&
        result.supplierOrderCode !== row.supplier_order_code)
      throw new ConflictException('SUPPLIER_REFERENCE_MISMATCH');
    return result;
  }

  private async lookup(row: HistoricalPurchase, input: PurchaseInput) {
    const result = await this.providers.lookupHistorical(row.supplier_id, input, row.supplier_order_code);
    if (result.kind === 'CONFIRMED' && row.supplier_order_code && row.supplier_order_code !== result.supplierOrderCode)
      throw new ConflictException('SUPPLIER_REFERENCE_MISMATCH');
    return result;
  }

  private async commit(
    db: ReadExecutor, row: HistoricalPurchase, actor: string, reference: string, items: string[],
    parts: ReturnType<typeof planArtifactDelivery>, fingerprints: string[],
  ) {
    await db.query(
      `INSERT INTO fulfillment_entitlement_claims(fingerprint,order_id)
       SELECT fingerprint,$2 FROM unnest($1::text[]) f(fingerprint) ORDER BY fingerprint`,
      [fingerprints, row.id],
    );
    const { keyring, currentKeyVersion } = fulfillmentKeyring(this.config);
    const encrypted = encryptUtf8(JSON.stringify(items), fulfillmentKey(keyring, currentKeyVersion),
      currentKeyVersion, `${row.id}:${row.owner_telegram_snapshot}`);
    const fulfillment = (await db.query<{ id: string }>(
      `INSERT INTO fulfillments(order_id,ciphertext,nonce,auth_tag,key_version,owner_telegram_snapshot,supplier_order_code_private)
       VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [row.id, Buffer.from(encrypted.ciphertext,'base64'), Buffer.from(encrypted.nonce,'base64'),
        Buffer.from(encrypted.authTag,'base64'), encrypted.keyVersion, row.owner_telegram_snapshot, reference],
    )).rows[0]!;
    await db.query(
      `INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,part_kind)
       SELECT $1,num,kind FROM unnest($2::text[]) WITH ORDINALITY parts(kind,num)`,
      [fulfillment.id, parts.map((part) => part.kind ?? 'LEGACY')],
    );
    await db.query(
      `INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload)
       VALUES('DELIVERY',$1,'delivery:'||$1::text,'{"phase":"P08_LIVE"}'::jsonb)`, [row.id],
    );
    await db.query(
      `UPDATE supplier_purchases SET state='PURCHASED',supplier_order_code=$2,last_error_code=NULL,
       finished_at=now(),lease_token=NULL,lease_expires_at=NULL WHERE id=$1`, [row.purchase_id, reference],
    );
    await db.query("UPDATE orders SET purchase_state='PURCHASED' WHERE id=$1", [row.id]);
    await db.query(
      `UPDATE purchase_attempts SET outcome='COMPLETED',normalized_outcome='CONFIRMED',
       supplier_order_code=$2,finished_at=now() WHERE id=$1`, [row.attempt_id, reference],
    );
    await db.query(
      `UPDATE worker_jobs SET state='SUCCEEDED',last_error_code=NULL,locked_by=NULL,
       lease_token=NULL,lease_expires_at=NULL,next_run_at=now() WHERE id=$1`, [row.job_id],
    );
    await db.query(
      `UPDATE reconciliation_cases SET status='RESOLVED',updated_at=now(),
       action_audit=jsonb_build_object('action','RECONCILED_ENCRYPTED_EVIDENCE','actor',$2::text) WHERE order_id=$1`,
      [row.id, actor],
    );
    await db.query(
      `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
       VALUES('FULFILLMENT_RECONCILE_EVIDENCE','order',$1,$2,'{"source":"api-v2"}')`, [row.id, actor],
    );
    await db.query(
      `INSERT INTO purchase_events(order_id,supplier_purchase_id,event_key,kind,previous_state,next_state)
       VALUES($1,$2,'v2-historical-recovered:'||$2::text,'PURCHASE_RECONCILED','RECONCILING','PURCHASED')`,
      [row.id, row.purchase_id],
    );
  }
}
