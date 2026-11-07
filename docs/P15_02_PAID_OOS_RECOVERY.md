# P15 paid-but-out-of-stock recovery

Payment state remains `PAID` after any supplier failure. Confirmed supplier completion alone permits `PURCHASED`; only encrypted fulfillment plus Telegram/ZIP acknowledgement permits delivery. A definitive test-provider OOS result is classified as `PURCHASE_FAILED`; live supplier responses without a proven no-debit contract remain `RECONCILING`.

Every unresolved paid purchase creates one `reconciliation_cases` row and one durable `recovery_notifications` outbox row. The customer message says the order was paid, stock is temporarily unavailable, no second payment is needed, and support is available. It never claims delivery, changes SKU/quantity/price, auto-refunds, or retries a POST. Owner actions remain manual review and safe delivery retry only; supplier purchase retry is intentionally absent because partner_ref lookup/idempotency and no-debit guarantees are unverified.
