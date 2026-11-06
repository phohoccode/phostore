# QA evidence

Ngày chạy: 2026-11-06. Các fixture payment dùng PostgreSQL schema cô lập và HTTP transport giả lập có chữ ký payOS; không tạo link ngân hàng thật, không chuyển tiền và không gọi supplier POST.

## Ma trận

| Hạng mục | Kết quả | Lệnh/bằng chứng |
|---|---|---|
| Customer repository + preview/quantity | PASS | `pnpm --filter @sumistore/customer test` — 9/9 |
| Payment engine | PASS | `pnpm --filter @sumistore/payments test` — 15/15; gồm snapshot quantity, stock/overflow, idempotency, signed webhook, duplicate/replay, late/wrong amount, concurrency |
| Bot regression + quantity UI | PASS | `pnpm --filter @sumistore/bot test` — 32/32 |
| Website `/checkout` quantity end-to-end qua adapter | PASS | `pnpm --filter @sumistore/api test` với `PAYMENT_RUNTIME_MODE=disabled PURCHASE_RUNTIME_MODE=disabled` — 36/36; test mới `quantity-checkout.test.ts` — 2/2 |
| Full workspace unit/integration suites | PASS | `PAYMENT_RUNTIME_MODE=disabled PURCHASE_RUNTIME_MODE=disabled NODE_ENV=test pnpm test` — 16 workspace projects hoàn tất, không có fail marker |
| Provider live adapter contract | PASS (controlled) | `pnpm --filter @sumistore/payments test`; `packages/payos/src/p04.test.ts` dùng fetch fixture, payload QR synthetic |
| Amount 1,2,3,5,10 | PASS | `apps/api/src/quantity-checkout.test.ts`: kiểm tra `unitPriceVnd=10000`, request amount `10000*quantity` |
| Invalid 0/negative/decimal/string/very large/max | PASS | Cùng test: API 400/422 theo lớp schema/engine |
| Stock/price thay đổi trước checkout | PASS | Cùng test và `packages/payments/src/index.test.ts`: revalidation dưới lock trả 422/`QUOTE_CHANGED` |
| Spam click/concurrent users/repeated payment | PASS | Payment test 20/12 concurrent calls; website test 20 repeated requests; chỉ một token/provider POST |
| Stale callback/revision/owner | PASS | Bot test stale/foreign/expiry; payment draft test owner/chat/revision |
| Duplicate webhook/out-of-order/late/wrong amount | PASS | Payment/API tests: inbox dedupe, PAID không bị expiry ghi đè, mismatch → `PAYMENT_REVIEW` |
| QR payload/ref/total | PASS (controlled) | Website test assert exact fixture payload, provider order code, amount, description; không phải bank QR |
| Full typecheck | PASS | `pnpm typecheck` |
| Configuration/read-only capability audit | PASS | `pnpm config:check`; `.qa-artifacts/telegram-quantity-payos/readiness.json` confirms website capability, Telegram policy block, maintenance enabled, quantity draft schema present |
| Focused build | PASS | `pnpm --filter @sumistore/api --filter @sumistore/customer --filter @sumistore/payments --filter @sumistore/bot build` |
| Full build | PASS | `pnpm build` sau changeset: toàn bộ 16 workspace projects build thành công |
| Targeted ESLint | PASS | `pnpm exec eslint apps/api/src/server.ts apps/api/src/quantity-checkout.test.ts apps/bot/src packages/contracts/src/customer.ts packages/contracts/src/payment.ts packages/customer/src packages/payments/src` |
| Full ESLint | PASS | `pnpm lint` sau khi sửa `globalThis.navigator` trong browser test |
| Telegram private-chat live E2E | BLOCKED | Không dùng external transcript/client trong audit; không tự gửi message/QR |
| Telegram Stars/XTR | BLOCKED | Không có Stars price/invoice/pre-checkout/successful-payment/refund adapter |
| Live payOS money movement | NOT_RUN | Không được phép tạo giao dịch/link thật trong QA |
| Supplier purchase/delivery production | NOT_RUN/BLOCKED | Worker entry chỉ có `CATALOG_SYNC`, log `purchaseEnabled:false`; P05 chỉ synthetic isolated |
| DB migration | PASS (isolated) | `isolatedTestDatabase()` load mọi `supabase/migrations/*.sql`, gồm `0015_bot_quantity_drafts.sql` |

## Kiểm tra policy bên ngoài

Ngày 2026-11-06, trang chính thức Telegram Stars trả HTTP 200 và nêu digital goods trong Telegram phải dùng currency `XTR`/Telegram Stars, không dùng currency khác hoặc third-party provider. Nội dung này chỉ dùng để phân loại blocker; không dùng để thay đổi sang Stars trong đợt này.

## Diễn giải trạng thái

`PASS` ở đây là test controlled/local hoặc contract test. Nó không có nghĩa đã có thanh toán live, QR ngân hàng live, Telegram client transcript, supplier purchase hay delivery thật. Các mục `BLOCKED`/`NOT_RUN` giữ nguyên để tránh dựng bằng chứng.

