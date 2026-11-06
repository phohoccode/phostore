# QA matrix và evidence

Ngày chạy: 2026-11-06. Provider fixtures là transport cô lập; không phải bank QR và không tạo payment link thật.

| Hạng mục | Kết quả | Lệnh/evidence |
|---|---|---|
| Payment engine | PASS | `pnpm --filter @sumistore/payments test` — 18/18 |
| payOS adapters | PASS | `pnpm --filter @sumistore/payos test` — 9/9 |
| Bot regression | PASS | `pnpm --filter @sumistore/bot test` — 33/33 |
| API regression | PASS | `PURCHASE_RUNTIME_MODE=disabled pnpm --filter @sumistore/api test` — 36/36 |
| Database queue | PASS | `pnpm --filter @sumistore/database test` — 8/8 isolated |
| Factory matrix | PASS | runtime.test — disabled/test/live × channels, config fail-closed |
| Quantity 1/2/3/5/10 | PASS | LIVE fixture amount `10000*quantity`, snapshot/PNG/caption match; one provider POST |
| Stale/foreign/price/stock/overflow | PASS | Existing payment/Bot tests return `QUOTE_CHANGED`, `QUANTITY_UNAVAILABLE`, `DRAFT_EXPIRED`, `AMOUNT_OUT_OF_RANGE` |
| Photo retry | PASS | First sendPhoto failure, `payqr` resends persisted QR; POST count remains 1 |
| Webhook signature/replay | PASS | 12 signed calls → one PAID, one PURCHASE job, one notification; invalid signature stays PENDING/400 |
| Local API | PASS | `/health` 200, `/ready` 200, unsigned webhook 400 with request IDs |
| Public tunnel | PASS after repair | Old hostname ENOTFOUND; new tunnel public health 200, unsigned webhook 400, Cloudflare header present; payOS webhook confirm succeeded |
| Authorized Telegram photo | PASS (TEST_ONLY) | `telegram-photo.json`: one allowlisted send HTTP 200, 3 photo variants, warning, 10,000 × 3 = 30,000 VND, PENDING; externalProviderPosts=0 |
| Telegram live E2E | NOT_RUN | No live intent or real provider QR sent |
| Live money movement | NOT_RUN | No live payment-link POST/transfer/refund; webhook configuration POST ran successfully |
| Supplier delivery | BLOCKED / FULFILLMENT_NOT_READY | Worker only `CATALOG_SYNC`, purchaseEnabled false |
| Typecheck | PASS | `pnpm typecheck` |
| Lint | PASS | `pnpm lint` |
| Build | PASS | `pnpm build` |
| Full workspace regression | PASS | PowerShell child env `PURCHASE_RUNTIME_MODE=disabled PAYMENT_RUNTIME_MODE=disabled NODE_ENV=test`; `pnpm test`, exit 0; 231 tests across suites, summary in evidence/workspace-tests.txt |
| Return/cancel safety | PASS | Local/public GET 200; injected callback query `status=PAID` leaves payment PENDING; API 36/36 rerun after routes added |
| Nginx syntax | PASS | Nginx 1.27 Alpine `nginx -t`, ephemeral container with config mounted read-only |
| Config | PASS | `pnpm config:check`; no secrets output |
| Prettier all workspace | BLOCKED by unrelated existing files | Six pre-existing files outside changeset; changed files formatted and diff check clean |

## Controlled transcript (redacted)

```text
check=ISOLATED_BOT_QR_PIPELINE quantity=3 unitPriceVnd=10000 amountVnd=30000
providerPostsForCheckout=1 qrDecodedMatchesPersisted=true externalProviderPosts=0 actualTelegramSends=0
check=AUTHORIZED_TEST_TELEGRAM_PHOTO_ONLY paymentMode=TEST actualTelegramSends=1
telegramPhotoAccepted=true captionContainsTestWarning=true amountVnd=30000 status=PENDING
```

TEST photo was sent only to the configured allowlisted owner, was not a payment request, and was not treated as receipt.

## Reproducible evidence

- `evidence/runtime.json`: read-only runtime/DB facts and HTTP request IDs, local/public 200/400, return/cancel 200, bot API 200, polling lock held.
- `evidence/telegram-photo.json`: authorized TEST send at 21:50 Asia/Saigon, messageId 70, 3 photo variants. This proves Telegram accepted a private-chat photo; client screenshot/read acknowledgement was not collected. No callbacks were attached to this temporary isolated fixture.
- `evidence/tunnel-repair.json`: public invalid-signature request ID `48d6a4b6-eb99-45db-a6b4-a6ff188a5ccd`, Cloudflare true, webhookRegistration CONFIRMED/URL matches, paymentLinkPosts 0. `confirm-webhook` is a configuration POST; zero payment-link POST does not mean zero HTTP POST.
- `evidence/workspace-tests.txt`: redacted summaries plus fixture correlation requestId `dd7aaa52-6c82-43d2-a07e-b037c94407c2`, HTTP 200, Telegram intent 12,000 × 3 = 36,000, PAID/outbox 1; fixture provider POST count 7 across website+Telegram, external provider POST 0.
- DB read-back: runtime existing LIVE/TELEGRAM_QR expired order count 1, PAID count 0. This existing row was not created by these QA scripts and is not evidence of a successful live payment.

A first full regression failed because queue tests shared runtime schema with a live worker (expected recover count 1, got 0). Tests now use an isolated schema; runtime queue code unchanged; database 8/8 and full workspace exit 0. A maintenance test also correctly failed while the guard was concurrently commented out; final guard restored and all 18 payment tests PASS.

The first API run inherited purchase live and rejected a synthetic fulfillment fixture (`P05_FIXTURE_PRODUCTION_FORBIDDEN`). The test child environment was explicitly isolated; no production .env mode was changed for this.
