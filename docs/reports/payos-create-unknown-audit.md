# Audit và sửa CREATE_UNKNOWN khi tạo QR payOS

Ngày: 06/11/2026, Asia/Saigon.

## Nguyên nhân đã xác minh

Đơn trong ảnh là `SS4DF3B8F2CE83E8F0`, payOS order code `1000000004`, tổng tiền 25.000 VND.

- Database lưu `CREATE_UNKNOWN`, không có QR, checkout URL hoặc payment link ID trước audit.
- SDK GET payOS trả về link đã tồn tại, số tiền 25.000 VND, trạng thái PENDING và chưa nhận tiền.
- Trang checkout payOS của đúng link hiển thị nội dung `CS31LXTMV75 SS4DF3B8F2CE83E8F0` (30 ký tự).
- `LiveQrPayosAdapter.create()` trước sửa giới hạn description phản hồi ở 25 ký tự, đồng thời yêu cầu bằng tuyệt đối description gửi đi. `PaymentEngine.checkout()` cũng có yêu cầu bằng tuyệt đối.
- payOS/ngân hàng thêm tiền tố định tuyến vào description hợp lệ. Hai điều kiện trên từ chối phản hồi thành công; catch của engine giữ `CREATE_UNKNOWN` và bỏ mất nguyên nhân lỗi.

Cấu hình webhook không sửa được lỗi này: lỗi xảy ra khi xử lý phản hồi tạo link, trước bước khách thanh toán và nhận webhook.

## Thay đổi

- Giữ giới hạn request 25 ký tự; cho phép description phản hồi tối đa 100 ký tự.
- Chấp nhận description bằng mã đơn, hoặc tiền tố chữ/số 1–32 ký tự, một dấu cách và nguyên mã đơn ở cuối. Vẫn kiểm tra chữ ký SDK, amount, order code, link ID, QR, URL HTTPS và chống tạo trùng. Không chấp nhận mã đơn khác, mã đơn nằm giữa chuỗi hoặc tiền tố dính liền mã đơn.
- Migration `0016_payment_transfer_description.sql` lưu nguyên description nhận từ payOS vào `payment_intents.transfer_description`.
- DTO có `transferDescription`; bot hiển thị nội dung chuyển khoản đầy đủ. Khi chưa có description được xác nhận, bot không tự dùng mã đơn thay cho nội dung ngân hàng.
- Lưu event `CREATE_FAILURE_<stage>` và log có cấu trúc chỉ chứa stage/order code, không chứa raw SDK error, SQL, credentials hoặc payload riêng tư. Timeout vẫn giữ trạng thái bất định và không tự POST lần hai.

Migration đã áp dụng vào database local. Các package đã biên dịch bằng `pnpm typecheck`; tiến trình API/Bot dev đã tự reload sau khi dist thay đổi. Local health/ready và public health đều HTTP 200.

## Xác minh

| Kiểm tra | Kết quả |
|---|---|
| `pnpm typecheck` toàn workspace | PASS |
| `pnpm lint` | PASS |
| Prettier các file sửa và `git diff --check` | PASS |
| payOS tests | 10 PASS |
| Payment tests, loại test maintenance đã lỗi trước audit | 17 PASS |
| API tests trong môi trường test với payment/purchase runtime disabled | 36 PASS |
| Bot tests trong cùng môi trường test | 33 PASS |
| Một lần tạo link thực bằng adapter đã sửa | PASS; order `1793982217912`, 25.000 VND; request description 20 ký tự, response 32 ký tự; QR dài 140 ký tự, bắt đầu `000201`; amount/order khớp |
| Hủy link kiểm tra ngay sau xác minh | payOS xác nhận CANCELLED |

Lệnh payment regression:

```powershell
pnpm --filter @sumistore/payments exec tsx --test --test-skip-pattern='LIVE maintenance' src/*.test.ts
```

Test `LIVE maintenance uses DB override then ENV fallback and never posts when blocked` đã lỗi trước thay đổi này vì phần kiểm tra maintenance bị comment trong workspace hiện hữu. Audit giữ nguyên thay đổi có sẵn đó; không coi toàn bộ payment suite là xanh. Các test khác có kiểm tra chống tạo trùng, amount/order mismatch, sai chữ ký, webhook replay, ownership, timeout, QR và caption có tiền tố.

Chưa thực hiện chuyển khoản ngân hàng hoặc gửi tin nhắn Telegram thật trong audit này. Lần gọi tạo/hủy link thực kiểm tra tích hợp payOS; test Bot kiểm tra pipeline gửi ảnh bằng transport cô lập.

## Đơn cũ và thao tác runtime

Trong quá trình kiểm tra ghi dữ liệu, audit đã nhầm chạy COMMIT trên đơn hiện hữu thay vì ROLLBACK, tạm lưu payload thử và chuyển trạng thái sang PENDING. Payload thử đã xóa ngay; một payload dựng lại trong bước phục hồi cũng đã xóa. Không giữ QR dựng lại và không xác nhận thanh toán.

Trạng thái cuối đã kiểm tra:

- Đơn `SS4DF3B8F2CE83E8F0` đã hết hạn lúc **23:20:59 ngày 06/11/2026**, trạng thái `EXPIRED`.
- Payment link ID và checkout URL đã liên kết lại với đúng link có sẵn từ SDK GET; lưu nội dung chuyển khoản đã đối chiếu trên trang checkout payOS.
- `qr_payload=NULL`; không cung cấp QR cho đơn đã hết hạn.
- Ghi event `AUDIT_LINK_ASSOCIATION_RECOVERED`. Không thay số tiền, chủ sở hữu, hạn thanh toán hoặc đánh dấu PAID.

Cần tạo đơn mới để kiểm tra trải nghiệm QR sau bản sửa; không kéo dài hạn hoặc tạo lại link cho đơn cũ.
