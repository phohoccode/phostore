# Triển khai hủy đơn khách hàng

## Chính sách

`customerCancellationPolicy` là nguồn quyết định server-side. Chỉ `ALLOW` khi đơn còn `PENDING_PAYMENT`, intent đang `PENDING`, provider/link đã xác định là pending, link chưa hết hạn, và không có purchase, fulfillment, refund, resolution, transaction hoặc receipt đang chờ xử lý. `DENY` dùng cho paid, expired, canceled, purchase/delivery/refund/review và terminal states. `RECONCILE` dùng cho create/link/payment không chắc chắn.

Nút `❌ Hủy đơn` chỉ xuất hiện trong chi tiết đơn đủ điều kiện. Danh sách giữ nút `Mở đơn`; không thêm nút hủy hàng loạt. Confirmation hiển thị mã, tên và số tiền, với `Xác nhận hủy` hoặc `Giữ đơn`. Handler không tin vào trạng thái UI: xác nhận luôn đọc lại owner và policy.

## Callback và kết quả

- `ordercancel:<publicCode>` mở confirmation.
- `ordercancelconfirm:<publicCode>` gọi `requestCustomerOrderCancellation`.
- `ordercancelkeep:<publicCode>` chỉ quay lại chi tiết, không ghi DB và không gọi provider.

Kết quả trung thực: `Đã hủy`, `đã thanh toán`, `đã hết hạn`, hoặc `Chưa thể xác nhận hủy... đang kiểm tra`. Sau hủy, detail/list hiển thị `Đã hủy`, bỏ nút thanh toán/hủy và QR cũ không được phát lại.

## Payment/database

Migration `0033_customer_order_cancellation.sql` thêm `PAYMENT_CANCELING`/`PAYMENT_CANCELED`, cancellation reason/time, intent cancellation state/attempt/lease/request time, transition guards và recovery index. `PAYMENT_CANCELED` chỉ hợp lệ khi unpaid, chưa purchase/fulfillment/refund. Một signed, on-time PAID receipt có thể thắng race cancel; receipt muộn sau cửa sổ race đi vào review.

Payment engine khóa intent/order, claim lease dùng chung cho mọi runtime, GET trạng thái remote trước khi cancel, kiểm tra orderCode/link/currency/binding, rồi mới gọi adapter cancel. Không tạo mã mới, QR mới, intent mới, refund, purchase hoặc delivery. Timeout, 401/429, malformed, NOT_FOUND, binding mismatch, partial-paid và provider UNKNOWN đều giữ recovery/UNKNOWN và chặn replacement. `recoverCancellations()` dùng lease/attempt budget và GET để hoàn tất hoặc đưa về reconcile.

## Tích hợp khác

Customer repository và web read-only trả `canCancel`, `canceledAt`, reason và các trạng thái mới. API/Admin map `CANCEL_PENDING`/`CANCELED`; fulfillment guard không enqueue công việc cho canceled order. payOS adapter giữ `PAYMENT_REVIEW` nếu trạng thái provider canceled/expired nhưng payload có tiền hoặc transaction.

## Rollback

Không rollback bằng cách xóa dữ liệu hoặc tái sử dụng `orderCode`. Khi cần dừng phát hành, tắt customer action ở bot/config và tiếp tục recovery/reconcile các intent pending. Rollback code phải giữ migration/state columns và read mapping cho đến khi mọi `PENDING`/`UNKNOWN` được xử lý; chỉ rollback schema sau snapshot và kế hoạch migration ngược được review.
