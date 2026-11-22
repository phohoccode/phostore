# Báo cáo triển khai P06 Customer Wallet V1

## 1. Audit và điểm tích hợp

Luồng QR cũ là `customer identity -> /checkout -> PaymentEngine -> payment_intents/payments/orders -> payOS -> /webhooks/payos -> payment_event_inbox -> worker_jobs(PURCHASE)`. Chức năng mới mở rộng cùng `PaymentEngine`, `payment_event_inbox` và worker job hiện hữu.

Top-up được phân loại bằng `wallet_topups.payos_order_code` và description `WT` đã lưu trong DB. Không suy luận loại nghiệp vụ từ amount hoặc nội dung chuyển khoản tự do. Webhook/reconciliation cùng drain inbox, lock top-up và lock wallet.

Checkout WALLET tạo order/payment intent/payment record, debit ledger, cập nhật balance, trạng thái `PAID` và job `PURCHASE` trong cùng transaction. Supplier API không được gọi trong transaction.

V2 NestJS không được sửa. QR payOS cũ vẫn dùng `PAYOS_QR` khi client không gửi `paymentMethod`.

## 2. File và schema

- `supabase/migrations/0068_customer_wallet.sql` thêm `customer_wallets`, append-only `wallet_ledger_entries`, `wallet_topups`, `wallet_refunds`, payment provider/method constraints và indexes. `0069` bổ sung outcome hợp lệ cho intent WALLET. `0070` bổ sung reconciliation constraints, customer-scoped idempotency và wallet order-code exclusion.
- `packages/payments/src/wallet.ts` chứa read API, top-up intent, verified credit, debit, refund và reconciliation report.
- `packages/payments/src/payment-intent.ts`, `payment-engine.ts`, `payment-quote.ts`, `payment-webhook.ts`, `payment-repository.ts` mở rộng checkout/webhook facade hiện hữu.
- `apps/api/src/customer-routes.ts`, `checkout-routes.ts`, `admin-routes.ts`, `server-shared.ts` thêm contract V1 và RBAC/read routes.
- `packages/contracts/src/payment.ts` thêm wallet DTO, payment method và payment view field.
- `packages/config/src/index.ts`, compose/env examples thêm `WALLET_TOPUP_ENABLED` và `WALLET_CHECKOUT_ENABLED`, mặc định `false`.
- `packages/payments/src/wallet.test.ts` giữ unit tests hiện có. `wallet.integration.test.ts` kiểm tra replay, concurrency, transaction rollback, refund replay và cursor trên PostgreSQL isolated schema.

Migration `0068`, `0069` và `0070` đã chạy thành công trên DB local/dev bằng `pnpm db:migrate`. Không chạy migration production.

## 3. Trạng thái và transaction boundaries

Top-up dùng `PENDING -> PAID_CREDITED`, hoặc `EXPIRED`, `RECONCILIATION_REQUIRED`, `FAILED`. Credit yêu cầu amount, currency, link/order code, description/merchant binding và chứng cứ provider phù hợp. Ledger credit có unique `(source_type, source_id, operation_type)`.

Wallet payment tạo `WALLET` payment và `PAID` intent/order. Debit lock `customer_wallets FOR UPDATE`, reject `INSUFFICIENT_BALANCE`, ghi ledger append-only rồi cập nhật balance. Unique source fence chống retry/double-click.

Refund tạo ledger `WALLET_REFUND` mới tham chiếu debit gốc và `wallet_refunds` unique theo order. Không sửa/xóa debit cũ. Refund tự động chỉ chạy khi purchase thất bại và fulfillment vẫn `NOT_READY`, tránh hoàn tiền trong trạng thái giao hàng không chắc chắn.

## 4. API/auth/error

Customer routes lấy `customerId` từ verifier hiện có, không nhận owner id từ body. Admin read routes dùng auth/RBAC hiện có, refund yêu cầu `owner`. Error envelope giữ `requestId`; các lỗi wallet chính là `WALLET_DISABLED`, `INSUFFICIENT_BALANCE`, `INVALID_TOPUP_AMOUNT`, `TOPUP_NOT_FOUND`, `REFUND_NOT_ELIGIBLE`.

Chi tiết request/response cho Gemini nằm trong `docs/P06_CUSTOMER_WALLET_API_CONTRACT.md`.

## 5. Bằng chứng kiểm thử

- PASS `pnpm db:migrate` trên local DB, migration `0068_customer_wallet.sql` applied.
- PASS `pnpm --filter @sumistore/payments exec tsx --test src/wallet.test.ts src/wallet.integration.test.ts` với replay top-up 100 lần, tạo QR đồng thời chỉ một provider create, chữ ký sai không credit, credit một ledger, concurrent debit không âm, WALLET checkout retry và unit idempotency.
- PASS cùng wallet integration suite với lỗi outbox rollback toàn transaction, refund đủ điều kiện qua `REFUND_PENDING -> REFUNDED`, refund đồng thời chỉ một ledger credit và cursor phân trang hợp lệ.
- PASS `pnpm --filter @sumistore/fulfillment typecheck` với bằng chứng ledger WALLET tại điểm eligibility/recovery, không yêu cầu payOS receipt cho đơn WALLET.
- NOT_PASS full `pnpm --filter @sumistore/fulfillment test` trong workspace hiện tại vì các fixture fulfillment cũ bị chặn bởi các gate `P05_LIVE_NO_GO_PLATFORM_COMPLIANCE_BLOCKED` và `P05_FIXTURE_PRODUCTION_FORBIDDEN`; đây là lỗi môi trường/fixture có sẵn, không phải test wallet mới.
- PASS API focused suite `customer-dashboard.test.ts` và `payment.test.ts`, 13/13.
- PASS database suite, 43/43.
- PASS workspace typecheck `pnpm typecheck`.
- PASS `pnpm --filter @sumistore/admin exec tsx --test src/lib/customer-wallet-client.test.ts`, 8/8.
- PASS package API/payments lint. Workspace lint còn FAIL ở các lỗi có sẵn ngoài phạm vi wallet trong `packages/catalog`, `packages/customer`, `packages/sumistore` và các browser test files.
- Existing payments suite có một FAIL không do wallet ở test coupon `missing minimum policy`, kỳ vọng `DISCOUNTS_UNAVAILABLE` nhưng runtime trả `DISCOUNT_PAYMENT_MINIMUM`. Các payment safety tests khác đã PASS trong lần chạy.
- NOT_RUN live payOS create/webhook, production migration, production deployment, supplier purchase thật, Telegram delivery thật.

## 6. Rollout, rollback và rủi ro

Giữ `WALLET_TOPUP_ENABLED=false` và `WALLET_CHECKOUT_ENABLED=false` cho production cho đến khi chủ dự án phê duyệt. Khi cần kill switch, tắt từng flag tạo top-up/checkout mới. Lịch sử ledger và top-up vẫn đọc/đối soát được khi schema còn tồn tại.

Rollback ứng dụng là tắt flag và triển khai bản code trước. Không xóa ledger hoặc reset migration. Rollback schema cần backup/PITR và quy trình DBA riêng, không tự thực hiện.

Rủi ro còn lại gồm provider live chưa được kiểm thử, policy pháp lý số dư trả trước/hoàn tiền/kế toán/thuế, và cần kiểm chứng worker production read/write privileges sau migration. Reconciliation mismatch chỉ báo cáo, không tự sửa số dư.

## 7. Xác nhận nghiệm thu

- V1 Fastify có ledger/read API/top-up/WALLET checkout/refund/admin read và feature flag.
- QR payOS cũ tương thích, client cũ mặc định `PAYOS_QR`.
- Không có mock provider trong runtime production. Synthetic provider chỉ được dùng trong test mode.
- Không gọi payOS live, không giao dịch tiền thật, không deploy và không thay đổi NestJS API V2.
- Chủ dự án cần phê duyệt live flag, migration production, chính sách refund và rà soát pháp lý Việt Nam trước khi công khai nạp tiền.
