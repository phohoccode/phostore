import { requestOrderRefund, verifiedCapturedPaymentSql } from '@sumistore/customer';
import type { Pool, QueryResultRow } from 'pg';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';

export class OrderResolutionError extends Error {
  constructor(readonly code: string, readonly status = 409) { super(code); }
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
  return {
    orderId: String(row.order_id), publicCode: String(row.public_code),
    productTitle: row.product_title_snapshot == null ? null : String(row.product_title_snapshot),
    quantity: Number(row.quantity), amountVnd: amount, currency: 'VND',
    capturedAmountVnd: row.captured_amount_vnd == null ? null : Number(row.captured_amount_vnd),
    capturedCurrency: row.captured_currency === 'VND' ? 'VND' : null,
    paymentState: String(row.payment_state), purchaseState: String(row.purchase_state), fulfillmentState: String(row.fulfillment_state),
    refundState: row.refund_state, resolutionState: row.order_resolution_state,
    refundRequest: row.refund_request_id ? { id: String(row.refund_request_id), status: row.refund_status, amountVnd: Number(row.refund_amount_vnd), createdAt: new Date(row.refund_created_at).toISOString(), updatedAt: new Date(row.refund_updated_at).toISOString() } : null,
    canRequestRefund: row.payment_state === 'PAID' && row.fulfillment_state !== 'DELIVERED' && row.refund_state === 'NONE' && !row.refund_request_id && row.captured_amount_vnd != null,
    canReview: row.refund_status === 'REQUESTED' && row.payment_state === 'PAID' && row.fulfillment_state !== 'DELIVERED' && row.refund_state === 'NONE',
    canRecordRefund: row.refund_status === 'REVIEW' && row.payment_state === 'PAID' && row.refund_state === 'NONE'
      && row.captured_amount_vnd != null && String(row.captured_amount_vnd) === String(row.refund_amount_vnd)
      && !['PURCHASING','RECONCILING'].includes(row.purchase_state)
      && !['DELIVERING','DELIVERY_UNCERTAIN','DELIVERED'].includes(row.fulfillment_state)
      && !row.refund_dispatch_conflict,
    canVerifyRefund: Boolean(verifierAvailable && row.refund_status === 'PENDING_CONFIRMATION' && row.refund_state === 'REFUND_PENDING'),
    needsAttention: row.payment_state === 'PAID' && row.fulfillment_state !== 'DELIVERED' && row.refund_state !== 'REFUNDED',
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
    slaDueAt: row.sla_due_at ? new Date(row.sla_due_at).toISOString() : null,
    slaOverdue: Boolean(row.sla_overdue),
  };
}
const resolution = 'p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status)';
const refundDispatchConflict = `EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='RUNNING')
 OR EXISTS(SELECT 1 FROM fulfillment_delivery_parts p JOIN fulfillments f ON f.id=p.fulfillment_id
   WHERE f.order_id=o.id AND p.state IN ('SENT','SENDING','SEND_UNKNOWN'))`;
const select = `SELECT o.id order_id,o.owner_telegram_snapshot,o.public_code,o.product_title_snapshot,o.quantity,o.total_snapshot_vnd,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,GREATEST(o.updated_at,r.updated_at,s.updated_at,n.updated_at) AS last_updated_at,${resolution} AS order_resolution_state,
 (CASE WHEN o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' THEN o.created_at + interval '24 hours' END) AS sla_due_at,
 (o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' AND o.created_at + interval '24 hours' < now()) AS sla_overdue,
 (${refundDispatchConflict}) AS refund_dispatch_conflict,
 r.id refund_request_id,r.status refund_status,r.amount_vnd refund_amount_vnd,r.created_at refund_created_at,r.updated_at refund_updated_at,r.revision,
 pay.amount_vnd AS captured_amount_vnd,pay.currency AS captured_currency,
 s.state AS supplier_state,s.attempt_count AS purchase_attempt_count,
 sp.availability_status AS stock_status,sp.availability_checked_at AS stock_checked_at,sp.availability_source AS stock_source,
 n.event AS notice_event,n.state AS notice_state,n.updated_at AS notice_updated_at,
 (o.payment_state='PAID' AND s.state='PURCHASED' AND o.fulfillment_state='DELIVERY_FAILED' AND o.refund_state='NONE'
  AND EXISTS(SELECT 1 FROM worker_jobs j JOIN fulfillments f ON f.order_id=j.aggregate_id
    WHERE j.aggregate_id=o.id AND j.kind='DELIVERY' AND j.state='FAILED' AND j.payload->>'phase'='P08_LIVE'
      AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state='PENDING')
      AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state IN ('SENDING','SEND_UNKNOWN'))
      AND NOT EXISTS(SELECT 1 FROM delivery_attempts a WHERE a.fulfillment_id=f.id AND a.outcome IN ('STARTED','UNCERTAIN')))) AS can_retry_delivery
 FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id
 LEFT JOIN supplier_purchases s ON s.order_id=o.id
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
    const events = (await this.pool.query('SELECT action,actor_subject,created_at FROM refund_request_events WHERE order_id=$1 ORDER BY created_at,id', [orderId])).rows;
    return dto({ ...row, timeline: events.map((event) => ({ action: String(event.action), actor: event.actor_subject ? String(event.actor_subject) : null, createdAt: new Date(event.created_at).toISOString() })) }, Boolean(this.refundVerifier));
  }
  async list(status?: string, page = 1, limit = 25, overdue = false) {
    const values: unknown[] = []; const where: string[] = ["o.payment_state='PAID'"];
    if (status) { values.push(status); where.push(`${resolution}=$${values.length}`); }
    if (overdue) where.push("o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' AND o.created_at + interval '24 hours' < now()");
    values.push(limit, (page - 1) * limit);
    const rows = (await this.pool.query(`${select} WHERE ${where.join(' AND ')} ORDER BY o.updated_at DESC,o.id DESC LIMIT $${values.length-1} OFFSET $${values.length}`, values)).rows;
    const count = (await this.pool.query(`SELECT count(*)::int n FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id WHERE ${where.join(' AND ')}`, values.slice(0, status ? 1 : 0))).rows[0]?.n ?? 0;
    return { items: rows.map((row) => dto(row, Boolean(this.refundVerifier))), page, limit, total: Number(count) };
  }
  async request(orderId: string, owner: string) {
    const order = await this.get(orderId, owner);
    if (!order) throw new OrderResolutionError('ORDER_NOT_FOUND', 404);
    await requestOrderRefund(this.pool, owner, order.publicCode);
    return this.get(orderId, owner);
  }
  async ownerAction(orderId: string, action: 'REVIEW'|'PENDING_CONFIRMATION'|'REFUNDED'|'REJECTED', subject: string, revision: number, evidence?: { reference: string; hash: string }) {
    if (action === 'REFUNDED') return this.recordVerifiedRefund(orderId, subject, revision);
    const c = await this.pool.connect(); try { await c.query('BEGIN');
      const row = (await c.query('SELECT r.*,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state FROM refund_requests r JOIN orders o ON o.id=r.order_id WHERE o.id=$1 FOR UPDATE',[orderId])).rows[0];
      if (!row) throw new OrderResolutionError('REFUND_REQUEST_NOT_FOUND',404);
      const id = String(row.id);
      if (!Number.isSafeInteger(revision) || revision !== row.revision) throw new OrderResolutionError('REVISION_CONFLICT');
      if (row.payment_state !== 'PAID' || row.fulfillment_state === 'DELIVERED' || row.refund_state === 'REFUNDED')
        throw new OrderResolutionError('REFUND_NOT_ELIGIBLE');
      const allowed = action === 'REVIEW' ? row.status === 'REQUESTED'
        : action === 'PENDING_CONFIRMATION' ? row.status === 'REVIEW'
        : ['REQUESTED', 'REVIEW'].includes(row.status);
      if (!allowed) throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
      if (row.refund_state !== 'NONE') throw new OrderResolutionError('REFUND_OUTCOME_UNCERTAIN');
      if (action === 'PENDING_CONFIRMATION') {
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
        // The existing fulfillment engine rechecks refund_state under the order lock.
        await c.query("UPDATE orders SET refund_state='REFUND_PENDING' WHERE id=$1 AND refund_state='NONE'", [row.order_id]);
      }
      const state = action === 'REVIEW' ? 'REFUND_REVIEW' : action === 'PENDING_CONFIRMATION' ? 'REFUND_PENDING_CONFIRMATION' : 'NEEDS_REVIEW';
      await c.query("UPDATE refund_requests SET revision=revision+1,status=$2,evidence_reference=COALESCE($3,evidence_reference),evidence_hash=COALESCE($4,evidence_hash) WHERE id=$1", [id, action, evidence?.reference ?? null, evidence?.hash ?? null]);
      await c.query("UPDATE orders SET order_resolution_state=$2 WHERE id=$1", [row.order_id,state]);
      await c.query("INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject,metadata) VALUES($1,$2,$3,$4,$5::jsonb)",[id,row.order_id,action,subject,JSON.stringify(evidence ?? {})]);
      await c.query("INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('P17_REFUND_ACTION','refund_request',$1,$2,$3::jsonb)", [id, subject, JSON.stringify({ action, orderId: row.order_id })]);
      await c.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
        VALUES($1,$2,$3) ON CONFLICT(order_id,event) DO NOTHING`,
      [row.order_id, `P17_REFUND_${action}`, `REFUND_${action}`]);
      await c.query('COMMIT'); return this.get(row.order_id);
    } catch(e){ await c.query('ROLLBACK'); throw e; } finally { c.release(); }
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
      await c.query(`UPDATE refund_requests
        SET revision=revision+1,status='REFUNDED',verified_by=$2,verified_at=$3,
            evidence_reference=$4,evidence_hash=$5
        WHERE id=$1 AND revision=$6 AND status='PENDING_CONFIRMATION'`,
      [row.id, verified.verifiedBy, verifiedAt, reference, hash, revision]);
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
