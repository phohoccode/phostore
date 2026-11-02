# P05 reconciliation playbook

P05 treats any POST that might have reached SumiStore as an unknown side effect. The operator must preserve the stable `partner_ref`, never press a blind retry, and record only safe evidence hashes and reason codes.

| Case | State | Action |
|---|---|---|
| timeout/socket hangup/5xx after request | `RECONCILING` | Do not POST again. Use a verified documented history lookup only if later approved; otherwise manual supplier review. |
| malformed/partial/wrong product/quantity/ref/cost | `RECONCILING` | Treat as unsafe response; do not deliver. Compare redacted response metadata and vendor records. |
| 401/403/insufficient/out-of-stock before acceptance | `PURCHASE_FAILED` | No entitlement or delivery. Investigate credentials/balance/catalog; a later retry needs a new reviewed policy. |
| lease expiry or worker crash after POST | `RECONCILING` | Fence old lease, preserve attempt, do not resend. |
| Telegram 403/missing user before send | `DELIVERY_FAILED` | Purchase stays completed; support can verify owner/channel. No automatic secret resend. |
| Telegram 429 before send | bounded queued retry | Retry delivery only with the same encrypted entitlement and max attempts; never repeat supplier purchase. |
| Telegram timeout/crash after send may have occurred | `DELIVERY_UNCERTAIN` | Stop retries and require operator/customer confirmation; never claim exactly-once delivery. |

The read-only admin queue is `/admin/fulfillment/reconciliation`. It shows safe reason codes, redacted supplier reference hash, attempt counts and timeline. There is no force-paid, refund, decrypt, supplier retry or uncertain-delivery retry endpoint. Any future action requires a separate reviewed mutation contract, actor audit, version precondition and explicit reason.

For a real future investigation, fetch supplier history only through a separately approved GET-only adapter after confirming retention, pagination, exact `partner_ref` lookup and privacy behavior. Current Partner documentation does not prove those guarantees. Do not import Tele API HMAC or async status assumptions into Partner v1.

The definitive-failure row above is a deterministic fake-provider contract only. The hard-blocked future live adapter conservatively classifies all non-201 responses, including 401/403/429, as AMBIGUOUS until the supplier proves no debit/acceptance semantics. An HTTP status alone is not permission to retry a live POST.
