# Audit hủy đơn của khách hàng

## Phạm vi

Luồng được audit là Telegram `/orders` → callback `ordercheck:<publicCode>` → chi tiết đơn → xác nhận `ordercancelconfirm:<publicCode>`. Mã đơn công khai chỉ là định danh; service vẫn kiểm tra Telegram owner ở repository và trong transaction.

## Source inventory

- `apps/bot/src/bot.ts`: callback grammar, ACK callback nhanh, owner-bound order lookup, confirmation/result rendering và maintenance recovery.
- `apps/bot/src/presenters.ts`: nút Hủy chỉ ở chi tiết, confirmation hai bước và thông báo kết quả.
- `packages/customer/src/index.ts`, `packages/customer/src/order-access.ts`: projection trạng thái, risk facts và scope theo owner.
- `packages/contracts/src/order-cancellation.ts`: policy dùng chung `ALLOW` / `DENY` / `RECONCILE`.
- `packages/payments/src/index.ts`: mutation, row lock, lease, remote GET/cancel, recovery và webhook race handling.
- `packages/payos/src/p04.ts`: phân loại trạng thái provider, giữ payment review khi payload đã có tiền/giao dịch.
- `supabase/migrations/0033_customer_order_cancellation.sql`: state, guard, audit fields và recovery index.
- `apps/api/src/admin-read-model.ts`, `apps/api/src/payment-routes.ts`, contracts và customer web: read model nhất quán cho Admin/web.

## Lifecycle matrix

| Điều kiện hiện tại | Hành động khách hàng | Kết quả |
|---|---|---|
| Owner đúng; `PENDING_PAYMENT`; intent `PENDING`; link payOS đã biết; provider `PENDING`; chưa purchase/fulfillment/refund/risk; chưa hết hạn | Cho Hủy → yêu cầu xác nhận | Remote GET, rồi cancel đúng link; chỉ sau khi xác minh mới `PAYMENT_CANCELED` |
| `CREATE_PENDING`, `CREATE_UNKNOWN`, `PAYMENT_RECONCILING`, `UNKNOWN`, pending webhook/risk event | Không cho hủy terminal | Reconcile trước; giữ `PAYMENT_CANCELING`/`PAYMENT_RECONCILING`, không QR mới, không orderCode mới |
| `PAID`, purchase/fulfillment đã bắt đầu, refund/review/case, transaction provider đã có | Không cho hủy | Giữ luồng thanh toán/mua/giao hiện hữu; hỗ trợ hoặc refund workflow nếu có |
| `PAYMENT_EXPIRED` | Không cho Hủy | Hiển thị hết hạn, khác với đã hủy; giữ lịch sử |
| Remote cancel được xác nhận | Hoàn tất | `PAYMENT_CANCELED`, `canceled_at`, reason; QR cũ bị chặn |
| Remote trả PAID trong race | Thanh toán thắng | Receipt hợp lệ chuyển sang `PAID` và worker hiện hữu xử lý; không nuốt tiền |
| Remote timeout/không rõ/DB commit lỗi | Không báo thành công | Lưu `UNKNOWN`/lease để recovery; GET sau khôi phục hoặc tiếp tục reconcile |

## Root cause và rủi ro

Trước thay đổi, giao diện không có customer cancellation và payment engine không có một mutation cross-runtime. Local/VPS dùng chung PostgreSQL/payOS nên retry tạo link có thể chạm cùng `orderCode` và lỗi payOS 231; việc cấp mã mới hoặc thay intent sẽ tạo nguy cơ hai link, thanh toán hoặc giao hàng trùng. Hủy phải dùng intent/orderCode hiện tại, khóa cùng một hàng trong PostgreSQL, và xác minh trạng thái provider trước terminal local state.

Các race quan trọng gồm webhook PAID trong lúc cancel, cancel/expiry/reconcile đồng thời, provider cancel thành công nhưng DB lỗi, và callback Telegram retry. Thiết kế dùng row lock + cancellation lease + trạng thái UNKNOWN/recovery; signed PAID receipt hợp lệ được ưu tiên theo quy tắc hiện hữu.

## Security audit

Mọi callback đều giới hạn grammar/độ dài Telegram, lookup theo `owner_telegram_id` và re-check dưới lock. Callback giả, callback cũ, forwarded message hoặc đổi user không đọc/ghi đơn của người khác. Provider secrets, checkout token và dữ liệu giao hàng không được đưa vào thông báo hủy.
