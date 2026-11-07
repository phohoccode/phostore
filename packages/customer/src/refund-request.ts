import type { Pool } from 'pg';

export class RefundRequestError extends Error {
  constructor(readonly code: string, readonly status = 409) { super(code); }
}

// Correlated to the authoritative order alias o. Shared by reads and mutations.
export const verifiedCapturedPaymentSql = `SELECT p.amount_vnd,p.currency FROM payment_intents i
  JOIN payments p ON p.id=i.payment_id AND p.order_id=i.order_id
  JOIN payment_event_inbox e ON e.event_key=p.provider_event_id
  JOIN payment_events a ON a.intent_id=i.id AND a.event_key=e.event_key AND a.kind='WEBHOOK_PAID'
  WHERE i.order_id=o.id AND i.status='PAID' AND p.status='PAID' AND p.currency='VND'
    AND p.amount_vnd=o.total_snapshot_vnd AND i.mode=o.payment_mode
    AND e.source='WEBHOOK' AND e.signature_verified AND e.result='PAID' AND e.processed_at IS NOT NULL
    AND e.remote_status='PAID' AND e.currency='VND' AND e.amount=p.amount_vnd
    AND e.reference=p.provider_transaction_id AND e.link_id=p.payos_payment_link_id
    AND e.order_code=i.order_code AND e.mode=i.mode
    AND a.reference_hash=encode(sha256(convert_to(p.provider_transaction_id,'UTF8')),'hex')
  ORDER BY p.updated_at DESC,p.id DESC LIMIT 1`;

/** Customer intent only. Never changes payment, purchase, or delivery state. */
export async function requestOrderRefund(pool: Pool, owner: string, publicCode: string) {
  if (!/^[1-9][0-9]{0,15}$/.test(owner)) throw new RefundRequestError('ORDER_NOT_FOUND', 404);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const order = (await c.query(`SELECT o.* FROM orders o JOIN customers u ON u.id=o.customer_id
      WHERE o.public_code=$1 AND o.owner_telegram_snapshot=$2 AND u.telegram_user_id=$2 FOR UPDATE OF o`,
    [publicCode, owner])).rows[0];
    if (!order) throw new RefundRequestError('ORDER_NOT_FOUND', 404);
    if (order.payment_state !== 'PAID' || order.fulfillment_state === 'DELIVERED' || order.refund_state === 'REFUNDED')
      throw new RefundRequestError('REFUND_NOT_ELIGIBLE');
    // Separate statement after the order lock sees a request committed by a racing process.
    const existing = (await c.query(`SELECT r.status,
      p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status) AS resolution
      FROM refund_requests r JOIN orders o ON o.id=r.order_id WHERE r.order_id=$1`, [order.id])).rows[0];
    if (existing) {
      await c.query('COMMIT');
      return { publicCode, resolutionState: String(existing.resolution), refundStatus: String(existing.status) };
    }
    if (order.refund_state !== 'NONE') throw new RefundRequestError('REFUND_NOT_ELIGIBLE');
    const captured = (await c.query(`SELECT pay.amount_vnd FROM orders o
      JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true WHERE o.id=$1`, [order.id])).rows[0];
    if (!captured || String(captured.amount_vnd) !== String(order.total_snapshot_vnd))
      throw new RefundRequestError('PAYMENT_CAPTURE_NOT_VERIFIED');
    const request = (await c.query(`INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd)
      VALUES($1,$2,$3) RETURNING id`, [order.id, owner, captured.amount_vnd])).rows[0]!;
    await c.query("UPDATE orders SET order_resolution_state='REFUND_REQUESTED' WHERE id=$1", [order.id]);
    await c.query("INSERT INTO refund_request_events(refund_request_id,order_id,action) VALUES($1,$2,'REQUESTED')", [request.id, order.id]);
    await c.query("INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('P17_REFUND_REQUESTED','refund_request',$1,'{}')", [request.id]);
    await c.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
      VALUES($1,'P17_REFUND_REQUESTED','REFUND_REQUESTED') ON CONFLICT(order_id,event) DO NOTHING`, [order.id]);
    await c.query('COMMIT');
    return { publicCode, resolutionState: 'REFUND_REQUESTED', refundStatus: 'REQUESTED' };
  } catch (error) {
    await c.query('ROLLBACK');
    throw error;
  } finally { c.release(); }
}
