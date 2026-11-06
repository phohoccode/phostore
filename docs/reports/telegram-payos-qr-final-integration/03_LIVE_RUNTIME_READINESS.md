# Live runtime readiness

Read-only probe: `evidence/runtime.json`, 2026-11-06 22:03 Asia/Saigon. Secret values omitted.

| Area | Fact | Readiness |
|---|---|---|
| Payment mode | `PAYMENT_RUNTIME_MODE=live` | Configured |
| Purchase mode | `PURCHASE_RUNTIME_MODE=live` | ENV configured; worker capability not wired |
| Factory | WEBSITE enabled; TELEGRAM_QR enabled; reason null | Adapter wiring ready; `PaymentHealth.policy=PLATFORM_COMPLIANCE_BLOCKED` remains |
| Maintenance | ENV false; DB true; effective true; DB row has updated_by/timestamp | BLOCKED for new checkout |
| Quantity schema | `bot_quantity_drafts=true`; migrations through 0015 | Ready |
| Bot polling | Enabled, polling mode, consumer advisory lock held | Running/configured; no live smoke |
| Telegram API | getMe 200/is_bot; getWebhookInfo 200/no webhook/pending 0 | Reachable |
| API local | health 200, ready 200, unsigned webhook 400 | Local route/signature guard verified |
| PayOS webhook | New Quick Tunnel `/webhooks/payos`; public health 200 and invalid signature 400; SDK webhook confirmation successful | Registration/routing verified; bank payment not verified |
| Return/cancel | Added safe informational routes, public HTTPS 200/200; redirect never confirms payment | HTTP verified; live browser-return smoke NOT_RUN |
| Provider | Live adapter validates credentials, signed response, amount/order/description/link/QR/HTTPS URL | Source ready; zero payment-link POST, one successful webhook configuration POST |
| Fulfillment | Worker only CATALOG_SYNC, `purchaseEnabled:false` | FULFILLMENT_NOT_READY |
| Platform risk | Telegram policy marker remains; deployment not called compliant | Risk accepted by task; no concealment/workaround |

## Required operational steps

1. Owner changes audited DB maintenance through controlled settings and confirms rollback.
2. Keep the current local tunnel running; Quick Tunnel hostname changes after restart and must be re-registered. Use stable production tunnel/HTTPS and deploy/test Nginx separately for production.
3. Owner explicitly approves one live smoke with real provider POST/test account; this audit did not do it.
4. Review and deploy fulfillment worker purchase/delivery wiring separately.

The local tunnel (PID 19004) is intentionally left running. Its executable was already installed. `.env` URLs were updated after successful public probe and payOS webhook confirmation; credentials/modes and DB maintenance were not changed. Existing processes can retain startup redirect URLs until restarted, so restart/reload the Bot with these URLs before an authorized live smoke. The current public route probe observes API dev reloading; no production service was deployed.

This audit does not treat `PURCHASE_RUNTIME_MODE=live` or the wording in `config:check` as proof of production supplier capability; the worker source is definitive.
