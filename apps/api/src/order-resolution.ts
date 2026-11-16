import { requestOrderRefund, verifiedCapturedPaymentSql } from '@sumistore/customer';
import { canRetryDeliverySql, canManualReviewSql } from '@sumistore/fulfillment';
import type { Pool, QueryResultRow } from 'pg';
import type { AdminOrderResolutionDto, RefundAdminAction, RefundAdminActionInput, RefundActionCapability } from '@sumistore/contracts';

export class OrderResolutionError extends Error {
  constructor(readonly code: string, readonly status = 409) { super(code); }
}
export function safeRefundOperatorText(value: string) {
  return ![...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) && !/[<>]/.test(value);
}

export type TrustedRefundVerification = {
  verifiedBy: string;
  verifiedAt: Date | string;
  amountVnd: number;
  currency: 'VND';
  reference: string;
  hash: string;
};

/**
 * This boundary must be backed by an independently trusted provider/bank
 * source. Operator-entered metadata alone is never a verifier.
 */
export type TrustedRefundVerifier = (input: {
  orderId: string;
  amountVnd: number;
  currency: 'VND';
  reference: string;
  hash: string;
}) => Promise<TrustedRefundVerification | null>;

function dto(row: QueryResultRow, verifierAvailable = false): AdminOrderResolutionDto {
  const amount = Number(row.total_snapshot_vnd);
  const canReview = row.refund_status === 'REQUESTED' && row.payment_state === 'PAID' && row.fulfillment_state !== 'DELIVERED' && row.refund_state === 'NONE';
  const supplierUncertain = ['PURCHASING', 'RECONCILING', 'PURCHASED'].includes(String(row.purchase_state)) || Boolean(row.supplier_refund_conflict);
  const canRecordRefund = row.refund_status === 'REVIEW' && row.payment_state === 'PAID' && row.refund_state === 'NONE'
    && row.captured_amount_vnd != null && String(row.captured_amount_vnd) === String(row.refund_amount_vnd)
    && !supplierUncertain && !['DELIVERING','DELIVERY_UNCERTAIN','DELIVERED'].includes(row.fulfillment_state) && !row.refund_dispatch_conflict;
  const canVerifyRefund = Boolean(verifierAvailable && row.refund_status === 'PENDING_CONFIRMATION' && row.refund_state === 'REFUND_PENDING');
  const canRecordManual = canRecordRefund || (row.refund_status === 'PENDING_CONFIRMATION' && row.refund_state === 'REFUND_PENDING' && !row.manual_refund_amount_vnd && row.payment_state === 'PAID' && !supplierUncertain && !row.refund_dispatch_conflict && !['DELIVERING','DELIVERY_UNCERTAIN','DELIVERED'].includes(row.fulfillment_state) && row.captured_amount_vnd != null && String(row.captured_amount_vnd) === String(row.refund_amount_vnd));
  const capability = (enabled: boolean, reason: string, requiredFields: Array<keyof RefundAdminActionInput> = [], requiresConfirmation = false): RefundActionCapability => ({ enabled, reason: enabled ? null : reason, requiredFields: ['revision', ...requiredFields], requiresConfirmation });
  const refundActions: Record<RefundAdminAction, RefundActionCapability> = {
    REVIEW: capability(canReview, 'REFUND_REVIEW_NOT_AVAILABLE'),
    RECONCILE: capability(row.refund_status === 'REVIEW' && row.payment_state === 'PAID' && row.refund_state === 'NONE' && row.fulfillment_state !== 'DELIVERED', 'REFUND_NOT_ELIGIBLE', ['reason','reference','hash']),
    PENDING_CONFIRMATION: capability(canRecordRefund, supplierUncertain ? 'REFUND_SUPPLIER_UNCERTAIN' : 'REFUND_NOT_ELIGIBLE', ['reference', 'hash']),
    RECORD_MANUAL_REFUND: capability(canRecordManual, supplierUncertain ? 'REFUND_SUPPLIER_UNCERTAIN' : 'REFUND_NOT_ELIGIBLE', ['amountVnd','method','transferredAt','reference','hash','reason','confirmedTransferred'], true),
    REFUNDED: capability(canVerifyRefund, verifierAvailable ? 'REFUND_NOT_ELIGIBLE' : 'REFUND_PROVIDER_UNVERIFIED', [], true),
    REJECTED: capability(['REQUESTED','REVIEW'].includes(row.refund_status) && row.refund_state === 'NONE' && row.payment_state === 'PAID' && row.fulfillment_state !== 'DELIVERED', 'REFUND_REJECT_NOT_AVAILABLE', ['reason'], true),
  };
  return {
    orderId: String(row.order_id), publicCode: String(row.public_code),
    productTitle: row.product_title_snapshot == null ? null : String(row.product_title_snapshot),
    quantity: Number(row.quantity), amountVnd: amount, currency: 'VND',
    capturedAmountVnd: row.captured_amount_vnd == null ? null : Number(row.captured_amount_vnd),
    capturedCurrency: row.captured_currency === 'VND' ? 'VND' : null,
    paymentState: String(row.payment_state), purchaseState: String(row.purchase_state), fulfillmentState: String(row.fulfillment_state),
    refundState: row.refund_state, resolutionState: row.order_resolution_state,
    refundRequest: row.refund_request_id ? { id: String(row.refund_request_id), status: row.refund_status, amountVnd: Number(row.refund_amount_vnd), rejectionReason: row.refund_rejection_reason == null ? null : String(row.refund_rejection_reason), createdAt: new Date(row.refund_created_at).toISOString(), updatedAt: new Date(row.refund_updated_at).toISOString() } : null,
    canRequestRefund: row.payment_state === 'PAID' && row.fulfillment_state !== 'DELIVERED' && row.refund_state === 'NONE' && !row.refund_request_id && row.captured_amount_vnd != null,
    canReview, canRecordRefund, canVerifyRefund, refundActions,
    nextStep: row.refund_status === 'REQUESTED' ? 'REVIEW' : row.refund_status === 'REVIEW' ? (supplierUncertain ? 'RECONCILE_SUPPLIER' : 'RECORD_MANUAL_REFUND') : row.refund_status === 'PENDING_CONFIRMATION' ? (verifierAvailable ? 'VERIFY_REFUND' : 'WAIT_PROVIDER_VERIFICATION') : null,
    refundEvidence: { manualTransferRecorded: Boolean(row.manual_refund_amount_vnd), providerVerificationAvailable: verifierAvailable, supplierLookupSupported: false },
    needsAttention: Boolean(row.needs_attention),
    timeline: row.timeline ?? [],
    revision: row.revision == null ? null : Number(row.revision),
    lastUpdatedAt: new Date(row.last_updated_at).toISOString(),
    recoveryNotice: row.notice_event ? {
      event: String(row.notice_event), state: String(row.notice_state), updatedAt: new Date(row.notice_updated_at).toISOString(),
    } : null,
    supplierEvidenceRedacted: row.supplier_state ? {
      purchaseState: String(row.supplier_state), attemptCount: Number(row.purchase_attempt_count ?? 0),
    } : null,
    stockFreshness: row.stock_checked_at || row.stock_status || row.stock_source ? {
      status: row.stock_status == null ? null : String(row.stock_status),
      checkedAt: row.stock_checked_at ? new Date(row.stock_checked_at).toISOString() : null,
      source: row.stock_source == null ? null : String(row.stock_source),
    } : null,
    canRetryDelivery: Boolean(row.can_retry_delivery),
    allowedActions: {
      canRetryDelivery: Boolean(row.can_retry_delivery),
      canManualReview: Boolean(row.can_manual_review),
    },
    slaDueAt: row.sla_due_at ? new Date(row.sla_due_at).toISOString() : null,
    slaOverdue: Boolean(row.sla_overdue),
  };
}
const resolution = 'p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status)';
const resolutionAttentionSql = "(o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED')";
const salesChannelSql = `(COALESCE(o.sales_channel,(SELECT i.sales_channel FROM payment_intents i WHERE i.order_id=o.id AND i.superseded_by IS NULL)))`;
const refundDispatchConflict = `EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='RUNNING')
 OR EXISTS(SELECT 1 FROM fulfillment_delivery_parts p JOIN fulfillments f ON f.id=p.fulfillment_id
   WHERE f.order_id=o.id AND p.state IN ('SENT','SENDING','SEND_UNKNOWN'))
 OR EXISTS(SELECT 1 FROM delivery_attempts d JOIN fulfillments f ON f.id=d.fulfillment_id WHERE f.order_id=o.id AND d.outcome IN ('SENT','UNCERTAIN'))`;
// A non-delivered order can still own supplier goods or ambiguous escrow.
const supplierRefundConflict = `EXISTS(SELECT 1 FROM supplier_purchases s WHERE s.order_id=o.id AND s.state <> 'FAILED')
 OR EXISTS(SELECT 1 FROM purchase_attempts a JOIN supplier_purchases s ON s.id=a.supplier_purchase_id WHERE s.order_id=o.id AND a.evidence_ciphertext IS NOT NULL)
 OR EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id)`;
const select = `SELECT o.id order_id,o.owner_telegram_snapshot,o.public_code,o.product_title_snapshot,o.quantity,o.total_snapshot_vnd,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,GREATEST(o.updated_at,r.updated_at,s.updated_at,n.updated_at) AS last_updated_at,${resolution} AS order_resolution_state,${resolutionAttentionSql} AS needs_attention,
 (CASE WHEN o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' THEN o.created_at + interval '24 hours' END) AS sla_due_at,
 (o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' AND o.created_at + interval '24 hours' < now()) AS sla_overdue,
 (${refundDispatchConflict}) AS refund_dispatch_conflict,
 (${supplierRefundConflict}) AS supplier_refund_conflict,
 r.id refund_request_id,r.status refund_status,r.amount_vnd refund_amount_vnd,r.rejection_reason refund_rejection_reason,r.manual_refund_amount_vnd,r.created_at refund_created_at,r.updated_at refund_updated_at,r.revision,
 pay.amount_vnd AS captured_amount_vnd,pay.currency AS captured_currency,
 s.state AS supplier_state,s.attempt_count AS purchase_attempt_count,
 sp.availability_status AS stock_status,sp.availability_checked_at AS stock_checked_at,sp.availability_source AS stock_source,
 n.event AS notice_event,n.state AS notice_state,n.updated_at AS notice_updated_at,
 ${canRetryDeliverySql('o', 's')} AS can_retry_delivery,
 ${canManualReviewSql('o', 'rc')} AS can_manual_review
 FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id
 LEFT JOIN supplier_purchases s ON s.order_id=o.id
 LEFT JOIN reconciliation_cases rc ON rc.order_id=o.id
 LEFT JOIN store_products product ON product.id=o.store_product_id
 LEFT JOIN supplier_products sp ON sp.supplier='SUMISTORE'
   AND ((o.supplier_product_snapshot IS NOT NULL AND sp.supplier_product_id=o.supplier_product_snapshot)
     OR (o.supplier_product_snapshot IS NULL AND sp.id=product.supplier_product_id))
 LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true
 LEFT JOIN LATERAL (SELECT notice.event,notice.state,
   GREATEST(notice.created_at,notice.sent_at,notice.dispatch_started_at) AS updated_at
   FROM recovery_notifications notice WHERE notice.order_id=o.id
   ORDER BY notice.created_at DESC,notice.id DESC LIMIT 1) n ON true`;

export class OrderResolutionService {
  constructor(readonly pool: Pool, readonly refundVerifier?: TrustedRefundVerifier) {}
  async get(orderId: string, owner?: string): Promise<AdminOrderResolutionDto | null> {
    const row = (await this.pool.query(`${select} WHERE o.id=$1 ${owner ? 'AND o.owner_telegram_snapshot=$2' : ''}`, owner ? [orderId, owner] : [orderId])).rows[0];
    if (!row) return null;
    const events = (await this.pool.query("SELECT action,actor_subject,created_at,metadata->>'reason' AS reason,metadata->>'hash' AS evidence_hash FROM refund_request_events WHERE order_id=$1 ORDER BY created_at,id", [orderId])).rows;
    return dto({ ...row, timeline: events.map((event) => ({ action: String(event.action), actor: event.actor_subject ? String(event.actor_subject) : null, note: event.reason == null ? null : String(event.reason), referenceHash: event.evidence_hash == null ? null : String(event.evidence_hash), createdAt: new Date(event.created_at).toISOString() })) }, Boolean(this.refundVerifier));
  }
  async list(status?: string, page = 1, limit = 25, overdue = false, channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN') {
    const values: unknown[] = []; const where: string[] = ["o.payment_state='PAID'"];
    // The default queue contains unresolved work; terminal history remains available by status.
    if (!status) where.push(resolutionAttentionSql);
    if (status) { values.push(status); where.push(`${resolution}=$${values.length}`); }
    if (overdue) where.push("o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' AND o.created_at + interval '24 hours' < now()");
    if (channel === 'UNKNOWN') where.push(`${salesChannelSql} IS NULL`);
    else if (channel) { values.push(channel); where.push(`${salesChannelSql}=$${values.length}`); }
    values.push(limit, (page - 1) * limit);
    const rowsQuery = this.pool.query(`${select} WHERE ${where.join(' AND ')} ORDER BY o.updated_at DESC,o.id DESC LIMIT $${values.length-1} OFFSET $${values.length}`, values);
    const countQuery = this.pool.query(`SELECT count(*)::int n FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id WHERE ${where.join(' AND ')}`, values.slice(0, -2));
    const [rowsResult, countResult] = await Promise.all([rowsQuery, countQuery]);
    const rows = rowsResult.rows;
    const count = countResult.rows[0]?.n ?? 0;
    return { items: rows.map((row) => dto(row, Boolean(this.refundVerifier))), page, limit, total: Number(count) };
  }
  async request(orderId: string, owner: string) {
    const order = await this.get(orderId, owner);
    if (!order) throw new OrderResolutionError('ORDER_NOT_FOUND', 404);
    await requestOrderRefund(this.pool, owner, order.publicCode);
    return this.get(orderId, owner);
  }
  async ownerAction(orderId: string, action: RefundAdminAction, subject: string, revision: number, evidence?: { reference: string; hash: string }, input: Partial<RefundAdminActionInput> = {}) {
    if (evidence) {
      evidence = { reference: evidence.reference.trim(), hash: evidence.hash.toLowerCase() };
      if (!evidence.reference || evidence.reference.length > 160 || !safeRefundOperatorText(evidence.reference) || !/^[a-f0-9]{64}$/.test(evidence.hash)) throw new OrderResolutionError('REFUND_EVIDENCE_REQUIRED', 422);
    }
    if (action === 'REFUNDED') return this.recordVerifiedRefund(orderId, subject, revision);
    const c = await this.pool.connect(); try { await c.query('BEGIN');
      const row = (await c.query('SELECT r.*,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state FROM refund_requests r JOIN orders o ON o.id=r.order_id WHERE o.id=$1 FOR UPDATE',[orderId])).rows[0];
      if (!row) throw new OrderResolutionError('REFUND_REQUEST_NOT_FOUND',404);
      const id = String(row.id);
      if (!Number.isSafeInteger(revision) || revision !== row.revision) throw new OrderResolutionError('REVISION_CONFLICT');
      if (row.payment_state !== 'PAID' || row.fulfillment_state === 'DELIVERED' || row.refund_state === 'REFUNDED')
        throw new OrderResolutionError('REFUND_NOT_ELIGIBLE');
      const manual = action === 'RECORD_MANUAL_REFUND';
      const transition = manual ? 'PENDING_CONFIRMATION' : action;
      const allowed = action === 'REVIEW' ? row.status === 'REQUESTED'
        : transition === 'PENDING_CONFIRMATION' ? (row.status === 'REVIEW' || (manual && row.status === 'PENDING_CONFIRMATION' && !row.manual_refund_amount_vnd))
        : ['REQUESTED', 'REVIEW'].includes(row.status);
      if (!allowed) throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
      if (row.refund_state !== 'NONE' && !(manual && row.status === 'PENDING_CONFIRMATION' && row.refund_state === 'REFUND_PENDING')) throw new OrderResolutionError('REFUND_OUTCOME_UNCERTAIN');
      if (manual && row.status === 'PENDING_CONFIRMATION' && (evidence?.reference !== row.evidence_reference || evidence?.hash !== String(row.evidence_hash).toLowerCase())) throw new OrderResolutionError('REFUND_EVIDENCE_IMMUTABLE');
      if (action === 'RECONCILE') {
        if (row.status !== 'REVIEW') throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
        if (!input.reason?.trim() || input.reason.trim().length > 500 || !safeRefundOperatorText(input.reason) || !evidence?.reference?.trim() || !/^[a-f0-9]{64}$/i.test(evidence.hash)) throw new OrderResolutionError('REFUND_EVIDENCE_REQUIRED', 422);
        const snapshot = (await c.query(`SELECT (${supplierRefundConflict}) AS supplier_conflict, (${refundDispatchConflict}) AS dispatch_conflict FROM orders o WHERE o.id=$1`, [orderId])).rows[0];
        const metadata = { reason: input.reason.trim(), reference: evidence.reference.trim(), hash: evidence.hash.toLowerCase(), paymentState: row.payment_state, purchaseState: row.purchase_state, fulfillmentState: row.fulfillment_state, ...snapshot, supplierLookupSupported: false };
        await c.query('UPDATE refund_requests SET revision=revision+1 WHERE id=$1', [id]);
        await c.query("INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject,metadata) VALUES($1,$2,'RECONCILE',$3,$4::jsonb)", [id,orderId,subject,JSON.stringify(metadata)]);
        await c.query("INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('P17_REFUND_RECONCILE','refund_request',$1,$2,$3::jsonb)", [id,subject,JSON.stringify(metadata)]);
        await c.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
          VALUES($1,'P17_REFUND_RECONCILE','REFUND_RECONCILE')
          ON CONFLICT(order_id,event) DO NOTHING`, [orderId]);
        await c.query('COMMIT'); return this.get(orderId);
      }
      if (transition === 'PENDING_CONFIRMATION') {
        if (!evidence?.reference || !/^[a-f0-9]{64}$/i.test(evidence.hash))
          throw new OrderResolutionError('REFUND_EVIDENCE_REQUIRED', 422);
        const captured = (await c.query(`SELECT pay.amount_vnd FROM orders o
          JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true WHERE o.id=$1`, [row.order_id])).rows[0];
        if (!captured || String(captured.amount_vnd) !== String(row.amount_vnd))
          throw new OrderResolutionError('PAYMENT_CAPTURE_NOT_VERIFIED');
        if (['PURCHASING', 'RECONCILING'].includes(row.purchase_state) ||
            ['DELIVERING', 'DELIVERY_UNCERTAIN'].includes(row.fulfillment_state))
          throw new OrderResolutionError('REFUND_OUTCOME_UNCERTAIN');
        const active = await c.query(`SELECT (${refundDispatchConflict}) AS conflict FROM orders o WHERE o.id=$1`, [row.order_id]);
        if (active.rows[0]?.conflict) throw new OrderResolutionError('REFUND_DELIVERY_CONFLICT');
        const supplier = (await c.query(`SELECT (${supplierRefundConflict}) AS conflict FROM orders o WHERE o.id=$1`, [orderId])).rows[0];
        if (row.purchase_state === 'PURCHASED' || supplier?.conflict) throw new OrderResolutionError('REFUND_SUPPLIER_UNCERTAIN');
        if (manual) {
          const transferredAt = new Date(input.transferredAt ?? '');
          if (!Number.isSafeInteger(input.amountVnd) || input.amountVnd !== Number(row.amount_vnd) || input.method !== 'BANK_TRANSFER' || input.confirmedTransferred !== true || !input.reason?.trim() || input.reason.trim().length > 500 || !safeRefundOperatorText(input.reason) || !Number.isFinite(transferredAt.getTime()) || transferredAt.getTime() > Date.now())
            throw new OrderResolutionError('REFUND_MANUAL_EVIDENCE_REQUIRED', 422);
        }
        // The existing fulfillment engine rechecks refund_state under the order lock.
        await c.query("UPDATE orders SET refund_state='REFUND_PENDING' WHERE id=$1 AND refund_state='NONE'", [row.order_id]);
      }
      if (action === 'REJECTED' && (!input.reason?.trim() || input.reason.trim().length < 3 || input.reason.trim().length > 500 || !safeRefundOperatorText(input.reason))) throw new OrderResolutionError('REFUND_REASON_REQUIRED', 422);
      const state = action === 'REVIEW' ? 'REFUND_REVIEW' : transition === 'PENDING_CONFIRMATION' ? 'REFUND_PENDING_CONFIRMATION' : 'NEEDS_REVIEW';
      await c.query(`UPDATE refund_requests SET revision=revision+1,status=$2,evidence_reference=COALESCE($3,evidence_reference),evidence_hash=COALESCE($4,evidence_hash),
        rejection_reason=CASE WHEN $2='REJECTED' THEN $5 ELSE rejection_reason END,
        manual_refund_amount_vnd=COALESCE($6,manual_refund_amount_vnd),manual_refund_method=COALESCE($7,manual_refund_method),manual_refund_transferred_at=COALESCE($8,manual_refund_transferred_at),manual_refund_notes=COALESCE($9,manual_refund_notes),manual_refund_confirmed=CASE WHEN $6 IS NOT NULL THEN true ELSE manual_refund_confirmed END
        WHERE id=$1`, [id, transition, evidence?.reference ?? null, evidence?.hash ?? null, input.reason?.trim() ?? null, manual ? input.amountVnd : null, manual ? input.method : null, manual ? new Date(input.transferredAt!) : null, manual ? input.reason!.trim() : null]);
      await c.query("UPDATE orders SET order_resolution_state=$2 WHERE id=$1", [row.order_id,state]);
      await c.query("INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject,metadata) VALUES($1,$2,$3,$4,$5::jsonb)",[id,row.order_id,action,subject,JSON.stringify({ ...evidence, reason: input.reason?.trim(), amountVnd: manual ? input.amountVnd : undefined, method: manual ? input.method : undefined, transferredAt: manual ? input.transferredAt : undefined })]);
      await c.query("INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('P17_REFUND_ACTION','refund_request',$1,$2,$3::jsonb)", [id, subject, JSON.stringify({ action, orderId: row.order_id })]);
      await c.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
        VALUES($1,$2,$3) ON CONFLICT(order_id,event) DO NOTHING`,
      [row.order_id, `P17_REFUND_${transition}`, `REFUND_${transition}`]);
      await c.query('COMMIT'); return this.get(row.order_id);
    } catch(e){ await c.query('ROLLBACK'); if ((e as { code?: string }).code === '23505') throw new OrderResolutionError('REFUND_REFERENCE_ALREADY_USED'); throw e; } finally { c.release(); }
  }

  /**
   * Verify the external refund without holding a SQL transaction, then CAS the
   * result under a fresh row lock. The default runtime has no verifier and
   * therefore remains fail-closed with REFUND_NOT_VERIFIED.
   */
  private async recordVerifiedRefund(orderId: string, subject: string, revision: number) {
    if (!this.refundVerifier) throw new OrderResolutionError('REFUND_NOT_VERIFIED', 422);
    const preflight = (await this.pool.query(`SELECT r.id,r.revision,r.status,r.amount_vnd,r.evidence_reference,r.evidence_hash,
        o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,
        pay.amount_vnd AS captured_amount_vnd,pay.currency AS captured_currency
      FROM refund_requests r JOIN orders o ON o.id=r.order_id
      LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true
      WHERE o.id=$1`, [orderId])).rows[0];
    if (!preflight) throw new OrderResolutionError('REFUND_REQUEST_NOT_FOUND', 404);
    if (!Number.isSafeInteger(revision) || revision !== Number(preflight.revision))
      throw new OrderResolutionError('REVISION_CONFLICT');
    if (preflight.status !== 'PENDING_CONFIRMATION' || preflight.refund_state !== 'REFUND_PENDING')
      throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
    if (preflight.payment_state !== 'PAID' || preflight.fulfillment_state === 'DELIVERED')
      throw new OrderResolutionError('REFUND_NOT_ELIGIBLE');
    const reference = String(preflight.evidence_reference ?? '');
    const hash = String(preflight.evidence_hash ?? '').toLowerCase();
    const capturedAmount = Number(preflight.captured_amount_vnd);
    if (!reference || !/^[a-f0-9]{64}$/.test(hash) || !Number.isSafeInteger(capturedAmount) || preflight.captured_currency !== 'VND' || capturedAmount !== Number(preflight.amount_vnd))
      throw new OrderResolutionError('REFUND_NOT_VERIFIED', 422);
    let verified: TrustedRefundVerification | null;
    try {
      verified = await this.refundVerifier({ orderId, amountVnd: capturedAmount, currency: 'VND', reference, hash });
    } catch {
      throw new OrderResolutionError('REFUND_VERIFICATION_FAILED', 502);
    }
    if (!verified || verified.currency !== 'VND' || verified.amountVnd !== capturedAmount || verified.reference !== reference || verified.hash.toLowerCase() !== hash || !/^[^\r\n]{1,128}$/.test(verified.verifiedBy))
      throw new OrderResolutionError('REFUND_NOT_VERIFIED', 422);
    const verifiedAt = new Date(verified.verifiedAt);
    if (!Number.isFinite(verifiedAt.getTime())) throw new OrderResolutionError('REFUND_NOT_VERIFIED', 422);

    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const row = (await c.query(`SELECT r.*,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state
        FROM refund_requests r JOIN orders o ON o.id=r.order_id WHERE o.id=$1 FOR UPDATE`, [orderId])).rows[0];
      if (!row) throw new OrderResolutionError('REFUND_REQUEST_NOT_FOUND', 404);
      if (Number(row.revision) !== revision) throw new OrderResolutionError('REVISION_CONFLICT');
      if (row.status !== 'PENDING_CONFIRMATION' || row.refund_state !== 'REFUND_PENDING')
        throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
      if (row.payment_state !== 'PAID' || row.fulfillment_state === 'DELIVERED')
        throw new OrderResolutionError('REFUND_OUTCOME_UNCERTAIN');
      // Verification performs I/O outside the transaction. Re-read the signed
      // capture after acquiring the order lock rather than trusting preflight.
      const captured = (await c.query(`SELECT pay.amount_vnd,pay.currency FROM orders o
        JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true WHERE o.id=$1`, [orderId])).rows[0];
      if (!captured || captured.currency !== 'VND' || Number(captured.amount_vnd) !== capturedAmount ||
          Number(row.amount_vnd) !== capturedAmount || row.evidence_reference !== reference ||
          String(row.evidence_hash).toLowerCase() !== hash)
        throw new OrderResolutionError('PAYMENT_CAPTURE_NOT_VERIFIED');
      const active = await c.query(`SELECT (${refundDispatchConflict}) AS conflict FROM orders o WHERE o.id=$1`, [orderId]);
      if (active.rows[0]?.conflict) throw new OrderResolutionError('REFUND_DELIVERY_CONFLICT');
      const supplier = (await c.query(`SELECT (${supplierRefundConflict}) AS conflict FROM orders o WHERE o.id=$1`, [orderId])).rows[0];
      if (['PURCHASING','RECONCILING','PURCHASED'].includes(row.purchase_state) || supplier?.conflict) throw new OrderResolutionError('REFUND_SUPPLIER_UNCERTAIN');
      await c.query(`UPDATE refund_requests
        SET revision=revision+1,status='REFUNDED',verified_by=$2,verified_at=$3
        WHERE id=$1 AND revision=$4 AND status='PENDING_CONFIRMATION'`,
      [row.id, verified.verifiedBy, verifiedAt, revision]);
      await c.query("UPDATE orders SET refund_state='REFUNDED',order_resolution_state='REFUNDED' WHERE id=$1 AND refund_state='REFUND_PENDING'", [orderId]);
      await c.query(`INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject,metadata)
        VALUES($1,$2,'REFUNDED',$3,$4::jsonb)`, [row.id, orderId, subject, JSON.stringify({ verifiedBy: verified.verifiedBy, evidenceHash: hash })]);
      await c.query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
        VALUES('P17_REFUND_VERIFIED','refund_request',$1,$2,$3::jsonb)`, [row.id, subject, JSON.stringify({ orderId, verifiedBy: verified.verifiedBy, evidenceHash: hash })]);
      await c.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
        VALUES($1,'P17_REFUND_REFUNDED','REFUND_REFUNDED') ON CONFLICT(order_id,event) DO NOTHING`, [orderId]);
      await c.query('COMMIT');
      return this.get(orderId);
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally { c.release(); }
  }
}
