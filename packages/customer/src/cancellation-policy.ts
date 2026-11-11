// Alias contract: o=orders, i=payment_intents, p=payments. No customer input SQL.
export const customerCancellationRiskSql = `(
  o.order_resolution_state<>'NONE' OR
  EXISTS(SELECT 1 FROM refund_requests cr WHERE cr.order_id=o.id) OR
  EXISTS(SELECT 1 FROM reconciliation_cases cc WHERE cc.order_id=o.id AND cc.status<>'RESOLVED') OR
  EXISTS(SELECT 1 FROM supplier_purchases cs WHERE cs.order_id=o.id) OR
  EXISTS(SELECT 1 FROM fulfillments cf WHERE cf.order_id=o.id) OR
  EXISTS(SELECT 1 FROM worker_jobs cj WHERE cj.aggregate_id=o.id AND cj.kind IN ('PURCHASE','DELIVERY')) OR
  EXISTS(SELECT 1 FROM payment_event_inbox ce WHERE ce.order_code=i.order_code AND ce.processed_at IS NULL AND ce.remote_status IN ('PAID','PAYMENT_REVIEW'))
)`;
export const customerCancellationColumns = `i.status AS intent_status,i.create_outcome,i.cancellation_state,
  p.status AS provider_status,p.provider_transaction_id,p.payos_payment_link_id,
  ${customerCancellationRiskSql} AS cancellation_blocked`;
