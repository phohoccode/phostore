# payOS 231 safe reissue state machine

1. Reserve and commit one immutable intent, payment row, merchant binding, and idempotency key.
2. Only that intent owner may issue the provider POST. A duplicate callback returns the existing intent and never posts again.
3. On signed create `00`, validate order code, amount, description, link ID, checkout URL, and QR; persist all fields before Telegram sends a photo.
4. On 231 or an ambiguous timeout, claim a bounded reconciliation lease and GET the same code. GET is never used to synthesize QR or prove ownership from code and amount alone.
5. Reuse is allowed only when the signed fact binds merchant, code, amount, link ID, and the durable QR/link already stored for this intent. Otherwise remain `PAYMENT_REVIEW`/`RECONCILE_REQUIRED`.
6. Migration `0035_payos_payment_attempts.sql` models up to three immutable attempts per order. A replacement is allowed only when the signed terminal remote record proves zero paid amount, no transactions, a materially older `createdAt`, a different signed order description, and the same merchant authority. The old attempt is marked superseded before the new POST; an ambiguous GET never creates a second attempt.
7. Signed late webhooks are matched to the exact merchant, link, order code, amount, description, and intent. Superseded or mismatched attempts never capture payment or enqueue fulfillment.

The reconciliation budget is three GET claims with backoff. 101, 401/403, 429, malformed, signature-invalid, timeout, pending, processing, paid, or nonzero terminal amount fail closed.
