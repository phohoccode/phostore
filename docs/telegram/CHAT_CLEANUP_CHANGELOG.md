# Chat cleanup changelog

## Navigation lifecycle

- Added `telegram_navigation_sessions` migration with one row per chat.
- Added repository read/save/clear methods and a per-chat in-memory cache/queue.
- Refactored bot rendering to edit compatible text in place and perform send-then-cleanup for incompatible messages and Reply Keyboard home.
- Added bounded delete behavior: only the previously tracked navigation ID can be deleted.
- Added `navigation.render`, `navigation.edit`, `navigation.delete`, `stale_callback` and `protected_message_skip` telemetry phases.

## Payment and fulfillment safety

- `showPayment` now returns the Telegram message ID when a QR or fallback is sent. Checkout retires the prior navigation only after that send succeeds; a pending QR is never tracked as transient UI.
- Recovery notification callbacks use the `notice:` prefix. Their original worker notification remains immutable while the bot renders the requested order screen separately.
- Existing payment, ownership, inventory, webhook, idempotency and worker delivery code is unchanged.

## Before/after call model

| Action | Before | After |
|---|---:|---:|
| text navigation with editable anchor | 1 send | 1 edit |
| Reply Keyboard home | 1 send | 1 send + 1 delete (required by Telegram message type) |
| text-to-QR checkout | 1 send QR, old text accumulated | 1 send QR, then delete one tracked navigation message |
| stale/protected fulfillment callback | source could be selected by generic editing | 1 new navigation render; source is never edited/deleted |

Local bot tests report all 68 cases passing. These numbers are Telegram API call shapes, not production latency measurements. The repository's phase telemetry should be used to compute staging/production P50/P95/P99; no production P95 claim is made here.
