# Implementation and state machine

`supabase/migrations/0025_recovery_notification_consumer.sql` adds `telegram_message_id`, recipient and dispatch-start snapshots, the terminal `FAILED` state, a pending index, legacy `SENDING` fencing, and an audit trigger. Production must apply this forward-only migration before Worker startup; the runtime checks the three new columns and fails closed when absent.

`packages/fulfillment/src/recovery-notifications.ts` uses PostgreSQL claim ordering with `FOR UPDATE SKIP LOCKED`, a UUID lease token, bounded attempts and a 90-second-or-longer lease. It never holds a SQL lock during Telegram HTTP. It logs safe heartbeat metrics and per-result status, attempt, duration, public order code, failure code and lease token.

State transitions:

| Result | State | Rule |
| --- | --- | --- |
| valid Telegram ACK | `SENT` | Requires positive message id, private chat and matching chat id from `TelegramPrivateTransport`; stores message id/time. |
| Telegram 429 with valid 1..3600 retry | `PENDING` | Retry-after is bounded and attempts remain below max. |
| 403/400/401 or invalid recipient | `FAILED` | Known terminal non-send; no spam retry. |
| timeout, network error, invalid ACK, DB uncertainty | `UNKNOWN` | No blind resend. |
| expired lease before dispatch marker | `PENDING` | Safe recovery of a worker crash before external dispatch. |
| expired lease after dispatch marker | `UNKNOWN` | Possible Telegram delivery; requires review. |
| delivered/order eligibility changed | `FAILED` | `ELIGIBILITY_CHANGED` or `STALE_DELIVERED`, with audit trigger. |

Purchase, payment and fulfillment states are never changed by notification delivery. The message contains only public order code, sanitized product title, payment truth and neutral/confirmed supplier wording; no supplier refs, credentials, ZIP, token or internal UUID is included.
