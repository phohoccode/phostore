# payOS QR in Telegram: implementation and runtime report

Date: 2026-11-06
Branch: `main`

## Result

The live payment path is implemented in source code, but a real payOS payment link was not created during this run. The configured environment is `PAYMENT_RUNTIME_MODE=disabled`, and the required HTTPS return and cancel URLs are absent. Existing public URLs checked for this purpose were not usable (`https://sumistore.me/` returned 503; `/payment/return` and `/payment/cancel` returned 404). Enabling live mode without those endpoints would fail closed with `PAYMENT_REDIRECT_URL_REQUIRED`.

Telegram private-chat verification passed for the configured test owner `1344816549`: Telegram `getMe` confirmed the bot, `getChat` confirmed a private chat with the matching numeric ID, and `getWebhookInfo` reported no active webhook. No message or QR was sent because payOS live configuration was incomplete.

## Implementation

- `packages/payments/src/index.ts` now selects an explicit disabled, synthetic test, or live payOS runtime. Live Telegram QR checkout is supported, reuses active intents, locks concurrent creation, scopes status and notification delivery to the Telegram owner, and requires signed webhook confirmation for `PAID`.
- `packages/payos/src/p04.ts` adds the production `LiveQrPayosAdapter`. It validates payOS responses, rejects `TEST_ONLY` and `MOCK_NOT_A_PAYMENT` payloads, and passes the exact payOS `qrCode` string to the caller.
- `apps/bot/src/payments.ts` renders the exact payOS payload as a PNG and sends it with grammY `replyWithPhoto`. A photo transport failure retries the same intent without creating another order.
- `apps/api/src/index.ts` and `apps/bot/src/index.ts` use the shared runtime selector. Disabled mode still exposes safe authenticated Admin read routes.
- `supabase/migrations/0012_telegram_live_qr.sql` permits the `LIVE` + `TELEGRAM_QR` snapshot while retaining immutable amount, owner, currency, provider, and sellable checks.
- `packages/config/src/index.ts` keeps only explicit runtime modes and validates live redirect URLs at the payment boundary. The obsolete `.env.example` test-only comment was replaced with the current live requirements.

## Guards retained

Authentication, authorization, Telegram owner checks, webhook signature verification, amount/currency/link/reference matching, idempotency, duplicate-update protection, payment state transitions, rate limits, secret redaction, and supplier purchase safeguards remain enforced. Live reconciliation cannot mark a payment `PAID` without a verified webhook. Supplier fulfillment remains disabled because the worker has no production purchase handler and the reviewed live supplier contract is not wired.

The removed development blockers were the hardcoded rejection of `LIVE` + `TELEGRAM_QR`, the polling-only `BOT_TEST_MODE`/allowlist gate, and the unconditional test-only notification filter. Test mode still requires its private allowlist; this is an intentional test safety boundary.

## Evidence

| Area | Result | Evidence |
|---|---|---|
| TypeScript | PASS | `pnpm typecheck` |
| Lint | PASS | `pnpm lint` |
| Build | PASS | `pnpm build` |
| Full tests | PASS | `pnpm test` after the notification filter fix |
| Payment tests | PASS | 13/13, including live adapter and concurrent webhook cases |
| API tests | PASS | 30/30 |
| Worker tests/runtime | PASS | 2/2; `--once` reported `status=ready`, `handlers=0` |
| Database migration | PASS | Migration `0012_telegram_live_qr.sql` applied to local PostgreSQL |
| API runtime | PASS | `/health` 200 and `/ready` 200 on `127.0.0.1:3001` |
| Admin browser QA | PASS | Existing authenticated browser QA reached real DB/API data and payment health read route |
| Telegram private chat | PASS | Real Telegram API `getMe`, `getChat`, and `getWebhookInfo` checks |
| Real payOS link/QR | BLOCKED | Missing HTTPS return/cancel URLs; runtime remained disabled |
| Telegram QR send | NOT_RUN | No real payOS link was created, so no QR was sent |
| Supplier purchase/fulfillment | NOT_RUN | Worker has no live purchase handler; no supplier POST was made |

## Operational limitations

Provide two operator-controlled HTTPS endpoints that are deployed and return a safe user-facing result, set `PAYMENT_RETURN_URL` and `PAYMENT_CANCEL_URL`, configure `PAYMENT_RUNTIME_MODE=live`, and restart API and Bot. Configure `PAYOS_WEBHOOK_URL` to the deployed signed webhook endpoint and verify the payOS merchant credentials before creating the first live link. This report does not claim live payment or fulfillment verification, and no money, supplier purchase, webhook simulation, or production configuration change was performed.
