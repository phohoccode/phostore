# Payment contract và changeset

## Contract hiện tại được tái sử dụng

Không tạo payment engine, webhook hay DTO checkout thứ hai. Quantity dùng contract hiện hữu:

- Bot callback: `qty:<product-token>` và `q:<draft-token>:<revision>:<1-5|custom|change|pay>`.
- Website: `POST /checkout` body `{ productToken, checkoutKey, quantity }`, quantity integer `1..100`; `GET /checkout/:token` đọc trạng thái.
- Engine: `PaymentEngine.checkout(productToken, owner, checkoutKey, quantity, expectedDraft?)`.
- Provider: `QrPayosPort.create/get/cancel/verify`; production implementation là `LiveQrPayosAdapter` trong `packages/payos/src/p04.ts`.
- Webhook: `POST /webhooks/payos`, provider signature được verify trong adapter trước khi engine ingest.

## Quantity và snapshot

1. Draft lưu owner Telegram, chat phải bằng owner, product token, revision, stage, quantity, unit price, stock/version snapshot và expiry trong `bot_quantity_drafts` (`supabase/migrations/0015_bot_quantity_drafts.sql`). RLS bật, quyền PUBLIC/anon/authenticated bị revoke.
2. `parseQuantity()` chỉ nhận chuỗi integer dương bounded; `createPreview()` và engine kiểm tra lại `Number.isSafeInteger`, quantity max và stock hiện tại.
3. Checkout re-read `CustomerRepository.checkoutSnapshot()` dưới transaction/row lock. Client không cung cấp unit price; nếu draft price/stock/version khác current snapshot thì trả `QUOTE_CHANGED`.
4. `total_snapshot_vnd = sale_price_snapshot_vnd * quantity` bằng `BigInt`; overflow trả `AMOUNT_OUT_OF_RANGE`. DB constraint kiểm tra công thức snapshot. Ví dụ 10.000 × 3 = 30.000; provider request nhận 30.000.
5. `PaymentView` hiện trả thêm `unitPriceVnd`, cùng `title`, `quantity`, `amountVnd`, `expiresAt`, `status`, mode/policy. Caption Bot hiển thị tên, đơn giá, số lượng, tổng, mã đơn, expiry và trạng thái.

## Ordering, idempotency và trạng thái

- Idempotency key là hash của `mode/channel/user/productToken/checkoutKey`; advisory lock theo `mode/channel/user/productToken` ngăn spam/concurrency.
- Active `CREATE_PENDING|CREATE_UNKNOWN|PENDING` cùng product/user được tái sử dụng nếu quantity giống; quantity khác trả `ACTIVE_ORDER_DIFFERENT_QUANTITY` hoặc `CHECKOUT_CONFLICT`. Không sửa số tiền payment đã phát hành.
- Order, payment, intent liên kết qua `order_id`, `payment_id`, Telegram owner snapshot, quantity, amount, expiry, provider PAYOS, VND, order code, callback token và idempotency key. Identity/snapshot/audit append-only do migration trigger bảo vệ.
- Provider create chạy sau reservation. Kết quả amount/orderCode/link/QR/URL được kiểm tra; lỗi mơ hồ giữ `CREATE_UNKNOWN`, click sau không POST lại.
- Webhook hợp lệ ghi inbox dedupe theo event key, kiểm tra signature, mode, currency, link, amount, expiry, reference reuse và trạng thái. Chỉ sau đó chuyển `PAID` và enqueue duy nhất một `PURCHASE` job. Duplicate/out-of-order/late/wrong amount vào `PAYMENT_REVIEW` hoặc trạng thái đóng phù hợp.

## Changeset thực hiện trong đợt này

- `packages/contracts/src/payment.ts`: thêm `unitPriceVnd` vào `PaymentView`.
- `packages/payments/src/index.ts`: select/serialize đơn giá snapshot để dùng chung cho Bot/Admin; giữ nguyên `PaymentEngine`, provider port, webhook và idempotency.
- `apps/bot/src/payments.ts`: caption TEST/LIVE hiển thị đủ đơn giá, quantity, total, status, expiry; QR vẫn lấy nguyên payload adapter.
- `apps/bot/src/p04_payment.test.ts`: kiểm chứng caption LIVE không thiếu các trường tiền.
- `apps/api/src/quantity-checkout.test.ts`: controlled provider fixture kiểm chứng website quantity 1/2/3/5/10, provider amount, dedupe, invalid input, stock/price change, webhook signature/amount/replay/expiry.
- `apps/api/package.json`/`pnpm-lock.yaml`: khai báo workspace dev dependency `@sumistore/customer` cho integration test.
- `tests/browser/admin-toast-isolated.mjs`: sửa tham chiếu global `navigator` để targeted/full ESLint chạy đúng trong module test; không thay đổi product behavior.

Không sửa Dashboard/Admin component và không thêm biến ENV mới. Migration quantity `0015_bot_quantity_drafts.sql` đã tồn tại trong source; test database load toàn bộ migration theo thứ tự.

## Giới hạn còn lại

- Runtime factory vẫn chặn `LIVE + TELEGRAM_QR` vì policy guard; direct Bot QR chưa được tuyên bố compliant.
- `apps/worker/src/index.ts` chưa đăng ký purchase/delivery handler production; job được enqueue sau PAID nhưng chưa có live fulfillment execution trong entry hiện tại.

