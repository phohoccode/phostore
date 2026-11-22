# Báo cáo triển khai P06 Customer Wallet V1

## 1. Audit và điểm tích hợp

Luồng QR cũ là `customer identity -> /checkout -> PaymentEngine -> payment_intents/payments/orders -> payOS -> /webhooks/payos -> payment_event_inbox -> worker_jobs(PURCHASE)`. Chức năng mới mở rộng cùng `PaymentEngine`, `payment_event_inbox` và worker job hiện hữu.

Top-up được phân loại bằng `wallet_topups.payos_order_code` và description `WT` đã lưu trong DB. Không suy luận loại nghiệp vụ từ amount hoặc nội dung chuyển khoản tự do. Webhook/reconciliation cùng drain inbox, lock top-up và lock wallet.

Checkout WALLET tạo order/payment intent/payment record, debit ledger, cập nhật balance, trạng thái `PAID` và job `PURCHASE` trong cùng transaction. Worker gọi API mua hàng sau commit. Các log `wallet_payment_success` và `wallet_insufficient_balance` chỉ chứa tên sự kiện.

V2 NestJS không được sửa. QR payOS cũ vẫn dùng `PAYOS_QR` khi client không gửi `paymentMethod`.

Website dùng bearer Supabase được Fastify ánh xạ qua `customer_identities` thành `customers.id`. Checkout lưu cùng `customerId` trên đơn. Bot Telegram tiếp tục dùng chủ sở hữu Telegram đã xác thực và luồng QR của Bot. Luồng ví chỉ nhận customer từ verifier Website, không dò theo email hoặc tên Telegram.

| Rủi ro | Kiểm soát |
| --- | --- |
| Webhook lặp, đối soát chạy đồng thời hoặc mã giao dịch trùng | Inbox giữ sự kiện, khóa top-up và reference trong PostgreSQL, ledger giữ unique theo nghiệp vụ. |
| Hai đơn cùng chi một số dư hoặc lỗi giữa debit và job | Khóa dòng ví và commit debit, order, payment, job trong một transaction. |
| Mất kết nối sau khi gửi yêu cầu tạo QR | Giữ intent và claim đã commit. GET đối soát có thể phục hồi kết quả, retry dùng lại idempotency key. |
| Refund lặp hoặc trạng thái supplier chưa chắc chắn | Khóa đơn, chỉ refund khi purchase đã thất bại và chưa có fulfillment hay chứng cứ giao hàng. |
| V2 legacy runtime hoặc Telegram Bot đọc chung inbox | Fastify V1 cấp quyền xử lý ví khi tạo PaymentEngine. Runtime khác bỏ qua top-up đã nằm trong inbox và từ chối nhận top-up trực tiếp. |
| Customer dùng định danh của người khác | Dùng `customerId` từ verifier, bắt buộc truy vấn lịch sử và top-up theo chủ sở hữu. |

## 2. File và schema

- `supabase/migrations/0068_customer_wallet.sql` thêm `customer_wallets`, append-only `wallet_ledger_entries`, `wallet_topups`, `wallet_refunds`, payment provider/method constraints và indexes. `0069` bổ sung outcome hợp lệ cho intent WALLET. `0070` bổ sung reconciliation constraints, customer-scoped idempotency và wallet order-code exclusion.
- `packages/payments/src/wallet.ts` chứa read API, top-up intent, verified credit, debit, refund và reconciliation report.
- `packages/payments/src/payment-intent.ts`, `payment-engine.ts`, `payment-quote.ts`, `payment-webhook.ts`, `payment-repository.ts` mở rộng checkout/webhook facade hiện hữu.
- `apps/api/src/customer-routes.ts`, `checkout-routes.ts`, `admin-routes.ts`, `server-shared.ts` thêm contract V1 và RBAC, gồm danh sách, chi tiết số dư và bộ lọc cho top-up và ledger.
- `packages/contracts/src/payment.ts` thêm wallet DTO, payment method và payment view field.
- `packages/config/src/index.ts`, compose/env examples thêm `WALLET_TOPUP_ENABLED` và `WALLET_CHECKOUT_ENABLED`, mặc định `false`.
- `packages/payments/src/wallet.test.ts` giữ unit tests hiện có. `wallet.integration.test.ts` kiểm tra replay, concurrency, transaction rollback, refund replay và cursor trên PostgreSQL isolated schema.

Migration `0068`, `0069` và `0070` đã chạy thành công trên DB local/dev bằng `pnpm db:migrate`. Không chạy migration production.

## 3. Trạng thái và transaction boundaries

Top-up dùng `PENDING -> PAID_CREDITED`, hoặc `EXPIRED`, `RECONCILIATION_REQUIRED`, `FAILED`. Credit yêu cầu amount, currency, link/order code, description/merchant binding và chứng cứ provider phù hợp. Ledger credit có unique `(source_type, source_id, operation_type)`.

Wallet payment tạo `WALLET` payment và `PAID` intent/order. Debit lock `customer_wallets FOR UPDATE`, reject `INSUFFICIENT_BALANCE`, ghi ledger append-only rồi cập nhật balance. Unique source fence chống retry/double-click.

Owner yêu cầu refund qua API. Một transaction khóa order, kiểm tra supplier purchase đã thất bại, fulfillment vẫn `NOT_READY` và không có bằng chứng đã nhận hàng, rồi ghi bút toán `WALLET_REFUND` cho debit gốc. `wallet_refunds` lưu lý do, người thực hiện và khóa unique theo order.

Đối soát đọc một snapshot PostgreSQL để kiểm tra tổng ledger với balance, top-up với receipt xác minh được, debit với order và payment, refund với debit gốc và trạng thái đơn. Admin xem riêng số top-up cần điều tra, kể cả top-up đã cộng tiền có sự kiện bất thường đến sau đó.

## 4. API/auth/error

Customer routes lấy `customerId` từ verifier hiện có, không nhận owner id từ body. Admin read routes dùng auth/RBAC hiện có, refund yêu cầu `owner`. Error envelope giữ `requestId`; các lỗi wallet chính là `WALLET_DISABLED`, `INSUFFICIENT_BALANCE`, `INVALID_TOPUP_AMOUNT`, `TOPUP_NOT_FOUND`, `REFUND_NOT_ELIGIBLE`.

Chi tiết request/response cho Gemini nằm trong `docs/P06_CUSTOMER_WALLET_API_CONTRACT.md`.

## 5. Bằng chứng kiểm thử

- PASS `pnpm db:migrate` trên PostgreSQL local, xác nhận migration `0068`–`0070`.
- PASS `pnpm --filter @sumistore/payments exec tsx --test src/wallet.test.ts src/wallet.integration.test.ts` với replay top-up 100 lần, tạo QR đồng thời chỉ một provider create, chữ ký sai không credit, credit một ledger, concurrent debit không âm, WALLET checkout retry và unit idempotency.
- PASS cùng wallet integration suite với số tiền, order code, nội dung hoặc merchant sai, giới hạn top-up, webhook đến trước response QR, timeout create có đối soát lại không POST lần hai, thanh toán sau expiry bị giữ để đối soát, lỗi outbox rollback toàn transaction, refund đồng thời chỉ một ledger credit và phân trang PostgreSQL.
- PASS `pnpm --filter @sumistore/fulfillment typecheck` với bằng chứng ledger WALLET tại điểm eligibility/recovery, không yêu cầu payOS receipt cho đơn WALLET.
- PASS full `pnpm --filter @sumistore/fulfillment test` với test environment cô lập, 53/53.
- PASS API focused suite `customer-dashboard.test.ts` và `payment.test.ts`, gồm phân quyền route ví, cách ly customer và cache headers.
- PASS existing checkout safety/index suites giữ hành vi QR khi `paymentMethod` bị bỏ qua. Test UI cũng xác nhận `PAYOS_QR` là lựa chọn mặc định.
- PASS `pnpm --filter @sumistore/worker exec tsx --test src/fulfillment-runtime.test.ts`, 33/33. Đơn WALLET đi qua purchase và delivery website, khởi động lại worker không mua lần hai; supplier timeout giữ debit và không refund mù.
- PASS database suite, 43/43.
- PASS workspace typecheck `pnpm typecheck`.
- PASS `pnpm --filter @sumistore/admin exec tsx --test src/lib/customer-wallet-client.test.ts`, 8/8.
- PASS package API/payments lint. Workspace lint còn FAIL ở các lỗi có sẵn ngoài phạm vi wallet trong `packages/catalog`, `packages/customer`, `packages/sumistore` và các browser test files.
- PASS full `pnpm --filter @sumistore/payments test`, 98/98. Các test payment safety, coupon và wallet đều PASS.
- PASS `pnpm test:smoke` với health/readiness và các admin unauthenticated checks.
- PASS UI tests checkout wallet, top-up modal và wallet client, 13/13.
- PASS V1/V2 loopback isolation dùng PostgreSQL local, payOS SDK ký test và V2 checkout detached, xác nhận V2 không đọc route wallet V1, V2 webhook không được V1 owner xử lý, còn hai webhook V1 lặp chỉ tạo một credit. Không sửa file V2.
- PASS V2 unit test 2/2 trong detached checkout. V2 integration isolation suite chưa chạy do detached checkout chưa build \`apps/api\`; verifier bảo toàn V1 không áp dụng được với baseline V2 lịch sử vì các thay đổi shared-package đã có trước task này.
- NOT_RUN live payOS create/webhook, production migration, production deployment, supplier purchase thật, Telegram delivery thật.

## 6. Rollout, rollback và rủi ro

Giữ `WALLET_TOPUP_ENABLED=false` và `WALLET_CHECKOUT_ENABLED=false` cho production cho đến khi chủ dự án phê duyệt. Khi cần kill switch, tắt từng flag tạo top-up/checkout mới. Lịch sử ledger và top-up vẫn đọc/đối soát được khi schema còn tồn tại.

Rollback ứng dụng là tắt flag và triển khai bản code trước. Không xóa ledger hoặc reset migration. Rollback schema cần backup/PITR và quy trình DBA riêng, không tự thực hiện.

Không phát hiện P0 mất tiền trong phạm vi audit local. Rủi ro còn lại gồm provider live chưa được kiểm thử, policy pháp lý số dư trả trước/hoàn tiền/kế toán/thuế, và cần kiểm chứng worker production read/write privileges sau migration. Reconciliation mismatch chỉ báo cáo, không tự sửa số dư.

## 7. Xác nhận nghiệm thu

- V1 Fastify có ledger/read API/top-up/WALLET checkout/refund/admin read và feature flag.
- QR payOS cũ tương thích, client cũ mặc định `PAYOS_QR`.
- Không có mock provider trong runtime production. Synthetic provider chỉ được dùng trong test mode.
- Không gọi payOS live, không giao dịch tiền thật, không deploy và không thay đổi NestJS API V2.
- Chủ dự án cần phê duyệt live flag, migration production, chính sách refund và rà soát pháp lý Việt Nam trước khi công khai nạp tiền.
