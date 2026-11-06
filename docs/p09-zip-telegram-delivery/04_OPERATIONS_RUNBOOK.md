# Vận hành P09

## Triển khai

1. Review migration 0020 và backup DB/khóa AES. Dừng worker và tạm dừng tạo checkout trong cửa sổ migrate. Không đổi các payment guard để mở bán. Đảm bảo không còn binary P08 chạy với schema/order mới.
2. Xác minh target qua `pnpm db:where` trong môi trường đã được vận hành duyệt. Cấu hình DATABASE_URL, token Telegram và khóa AES/version cũ; không thêm ENV. Migration runtime/local: `pnpm db:migrate`; target remote dùng quy trình được duyệt của dự án. Không seed/reset database.
3. Kiểm tra migration 0020; đơn đã tồn tại có delivery_format=P08. Không thay định dạng của những đơn đó. New order default ZIP_V1, snapshot có trigger bất biến. Không cấp quyền trực tiếp metadata cho user công khai.
4. Build/reload bằng `pnpm dev` trong cửa sổ được duyệt. Lệnh rebuild rồi khởi chạy cả API/Admin/Bot/Worker; có thể thực hiện external side effects theo queue hiện có. Phiên P09 này KHÔNG chạy lệnh đó, KHÔNG migrate database runtime và KHÔNG khởi động live worker. Dùng `pnpm dev:worker` khi chỉ cần restart worker sau build theo quy trình shop.
5. Xác minh heartbeat và status. Một đơn mới chỉ DELIVERED sau tất cả info parts và ZIP part đều SENT, message_id >0. Worker transport chỉ nhận ACK chat.type=private và chat.id bằng owner snapshot. Không dựa vào PAID hay PURCHASED để kết luận giao thành công.

## Kiểm tra an toàn

SQL read-only cho order đã biết (bind `$1`, không in secrets):

```sql
SELECT o.public_code,o.payment_state,o.purchase_state,o.fulfillment_state,o.delivery_format,
       p.part_no,p.part_kind,p.state,p.message_id,p.attempts,p.last_error_code
FROM orders o JOIN fulfillments f ON f.order_id=o.id
JOIN fulfillment_delivery_parts p ON p.fulfillment_id=f.id
WHERE o.id=$1 ORDER BY p.part_no;
```

Owner binding kiểm tra boolean giữa orders.owner_telegram_snapshot, supplier_purchases.customer_owner_snapshot và fulfillments.owner_telegram_snapshot. Chat ACK kiểm tra ở transport; DB giữ message_id, không lưu nguyên Telegram response chứa echo. Nếu cần đối chiếu Telegram, chủ shop/khách xác nhận đúng chat + message IDs. Không in ciphertext giải mã, ZIP, tài khoản, supplier response hoặc bot token vào diagnostic/log.

## Retry và reconciliation

- Info SENT/ZIP 429: retry tự động theo retry_after hợp lệ 1–300 giây và tối đa số lần P08; chỉ ZIP PENDING.
- 400/403: sửa nguyên nhân rồi owner dùng POST `/admin/fulfillment/:id/retry-delivery`, body rỗng. Không có recipient override, reveal hoặc retry-purchase. SENT không reset.
- Timeout, mất ACK, mất lease, DB commit failure: đợi recovery lease ghi SEND_UNKNOWN/DELIVERY_UNCERTAIN. Owner retry bị từ chối; manual-review để ghi nhận điều tra. Không xóa part/job/dedupe để ép gửi.
- DELIVERY_PACKAGING_INVALID: supplier đã dispatch đúng một lần, evidence mã hóa giữ lại, order RECONCILING. Điều tra payload/metadata bằng quy trình kiểm soát; không mua lại. Không sửa snapshot bằng cách tắt trigger. Recovery evidence hiện có cần preview/review cho đúng order và không gửi lại lịch sử đã SENT.
- Nếu worker chết trước send, chính sách P08 bảo thủ có thể đưa vào uncertainty dù chưa thực sự gửi; không suy đoán an toàn từ việc không thấy message trên máy vận hành.

## Rollback

Dừng worker, đặt PURCHASE_RUNTIME_MODE=disabled theo quy trình, giữ schema 0020 và toàn bộ encrypted data/outbox/message IDs. Không drop migration hoặc chuyển ZIP_V1 thành P08. Không chạy worker P08 cũ khi còn đơn ZIP_V1; rollback an toàn là tạm ngừng fulfillment rồi triển khai bản sửa có hiểu ZIP_V1. Có thể rollback frontend/API chỉ khi vẫn tương thích schema và không làm mất metadata. Không reset payment, repurchase hoặc refund trong rollback này.

## Kiểm chứng live cuối cùng

LIVE_NOT_VERIFIED. Chỉ sau phê duyệt riêng cho một giao dịch với SKU, qty, tổng tiền tối đa và private owner: thanh toán hợp lệ, kiểm tra đúng một supplier dispatch, khách nhận info + ZIP, kiểm tra đúng N payload và ACK đủ. Dừng ngay nếu uncertain; không thực hiện lại thử nghiệm tự động. Không dùng các approval giao hàng P08 trong báo cáo cũ làm approval cho P09.
