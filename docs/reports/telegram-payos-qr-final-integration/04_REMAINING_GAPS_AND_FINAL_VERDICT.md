# Remaining gaps và final verdict

## Verdict flags

| Acceptance question | Verdict | Evidence |
|---|---|---|
| QR SENT IN TELEGRAM? | **YES — TEST_ONLY only** | Authorized test send HTTP 200, photo accepted, 10,000 × 3 = 30,000 VND, caption says không chuyển khoản. No live QR. |
| REAL PROVIDER QR? | **NO** | Controlled fixtures decoded; externalProviderPosts=0; no bank QR/live link. |
| LIVE PAYMENT VERIFIED? | **NO** | No live payment-link POST/transfer; unsigned local webhook 400; signed fixtures isolated. Webhook registration alone is not payment verification. |
| AUTO DELIVERY WORKS? | **NO** | PAID enqueues PURCHASE, but production worker only CATALOG_SYNC; FULFILLMENT_NOT_READY. |
| Server total correct? | **YES in controlled tests** | Quantity 1/2/3/5/10, 10,000 VND unit, provider request/snapshot/PNG caption match. |
| Duplicate protection? | **YES in controlled tests** | 12 concurrent checkout/webhook calls → one intent/provider POST and one job/notification. |
| Webhook protection? | **YES in controlled tests** | SDK signature plus amount/link/order/currency/reference/expiry/replay checks active. |

## Remaining gaps

- DB maintenance remains effective (`sales_maintenance=true`) and intentionally blocks new checkout before provider POST.
- Old public tunnel was ENOTFOUND; repaired local tunnel now returns health 200 / invalid webhook 400 and payOS confirms registration. Real bank webhook acceptance remains NOT_RUN.
- Telegram live payOS QR is technically wired but metadata remains `PLATFORM_COMPLIANCE_BLOCKED`. This is not described as Telegram-compliant.
- No Telegram live private-chat E2E, live provider payment, refund/reconciliation smoke, or supplier POST.
- Production automatic purchase/delivery is unimplemented in `apps/worker/src/index.ts`.

## Files changed

- `.env.example`
- `apps/api/src/quantity-checkout.test.ts`
- `apps/api/src/server.ts`, `apps/api/src/server.test.ts`, `deploy/nginx.production.conf` (informational return/cancel and routing)
- `apps/bot/src/bot.ts`, `apps/bot/src/p03.test.ts`, `apps/bot/src/payments.ts`, `apps/bot/src/presenters.ts`
- `packages/payments/src/index.ts`, `packages/payments/src/index.test.ts`, `packages/payments/src/runtime.test.ts`
- `packages/payos/src/p04.ts`, `packages/payos/src/p04.test.ts`
- `packages/database/src/queue.test.ts` (isolated test schema; no production behavior)

No Admin Dashboard source, migration history, credentials, supplier endpoint or production payment state was changed.

Source integration and authorized QA are complete. `pnpm test`, typecheck, lint and build passed. A single real payOS link/payment and Telegram live QR receipt still require the explicit smoke approval specified in task D7; none was assumed. The one actual Telegram photo was TEST_ONLY and cannot satisfy REAL PROVIDER QR or LIVE PAYMENT VERIFIED.
