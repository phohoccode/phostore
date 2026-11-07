# P17 Operations Runbook

1. Apply the forward-only migration through the normal migration runner. The local development database has completed `0027`; production still requires the normal deployment review.
2. Owner opens `order-resolutions`, checks payment/purchase/delivery evidence and moves a request to `REVIEW`.
3. If a manual external refund is started, record `PENDING_CONFIRMATION`; this does not claim money was returned.
4. Only an independently verified provider/bank evidence adapter wired as `TrustedRefundVerifier` may enable `REFUNDED`; a reference typed by an operator is insufficient. Verification runs outside the SQL transaction and the final write rechecks the order revision and delivery conflict.
5. Never retry supplier purchase for an ambiguous result. Use the existing safe delivery retry only when entitlement is already purchased and delivery is eligible.
6. Recovery notifications use the existing P16B outbox/consumer and event dedupe. Telegram 429/403/unknown behavior remains governed by that consumer.
7. Preserve all payment, purchase, fulfillment and refund request history. Rollback means disabling new entry points and correcting forward state, never dropping tables or rewriting snapshots.

SLA review: query `GET /admin/order-resolutions?overdue=true` at least once per Owner shift. The response includes `slaDueAt`/`slaOverdue`; this is an explicit review queue and does not send an automatic customer or supplier message. The persistent local database has `0027_p17_refund_guards.sql`; apply the same forward-only chain after the normal production review before enabling P17 there.
