# Kiến trúc và contract

Migration 0020 gắn delivery_format=P08 cho toàn bộ đơn tồn tại, sau đó default ZIP_V1 cho đơn mới. Trigger chụp delivery_metadata_snapshot khi INSERT từ store_products, tự bỏ qua dữ liệu snapshot do caller gửi. UPDATE format/snapshot bị từ chối. Những đơn P08 chưa mua, đang gửi, đã gửi hoặc SEND_UNKNOWN vẫn giữ planner P08.

Tin nhắn plain text, không parse_mode:

```text
📌 THÔNG TIN SẢN PHẨM
📦 Sản phẩm: <product_title_snapshot>
🧾 Mã đơn: <public_code>
🔢 Số lượng: <quantity>
💰 Đã thanh toán: <total_snapshot_vnd> VNĐ
🕒 Tạo đơn: <created_at tại Asia/Ho_Chi_Minh> (giờ Việt Nam)

📋 MÔ TẢ SẢN PHẨM
<description đã duyệt, nếu có>

⚙️ HƯỚNG DẪN SỬ DỤNG
<usageInstructions, nếu có>

🛡️ BẢO HÀNH / LƯU Ý
<warrantyPolicy, nếu có>

📎 Tài khoản / key được đóng gói trong tệp ZIP gửi tiếp theo. Giữ riêng tệp này.
```

Không nói đã giao thành công trước ACK. Phần trống ẩn; dài chia 3500 units, không cắt surrogate pair. Caption: “📦 Tệp tài khoản / key của đơn <code> · <N> sản phẩm. Chỉ sử dụng cho tài khoản của bạn.”

SumiStore_<code>.zip chứa README.txt (mã, tên, qty, cách mở) và đúng N account_01.txt/.json ... account_100.txt/.json. Giữ nguyên bytes UTF-8 nguồn normalized, bao gồm whitespace JSON và CRLF text, không đổi tên key/value. JSON có cấu trúc hợp lệ dùng .json; text dùng .txt. Không dùng tên supplier làm entry. STORE level=0 tránh tỷ lệ giải nén lớn; timestamp cố định 1980, ordering ổn định. Không đọc ZIP ngoài, không symlink hoặc nested file tự phát. 100 item, 65536 bytes/item, tổng ZIP 8 MiB; vượt mức hoặc sai qty/duplicate/unicode/binary bị từ chối toàn bộ, không tạo ZIP thiếu.

PENDING → SENDING (dispatch transaction) → SENT với message_id hoặc PENDING khi Telegram xác nhận không gửi hoặc SEND_UNKNOWN khi chưa biết. Mỗi info part và ZIP có part_kind riêng, dùng cùng durable CAS/lease. Chỉ hết phần chưa SENT mới DELIVERED. Info SENT/ZIP thất bại chỉ retry ZIP. ZIP không thể đi trước info trong thứ tự bình thường. 429 retry có giới hạn; 400/403 cần owner retry; timeout/ACK sai/DB commit failure đợi recovery rồi DELIVERY_UNCERTAIN, không retry tự động. Không có thêm supplier POST.

ZIP chỉ trong RAM worker, không ghi disk/temp/object storage. DB chỉ encrypted entitlement/evidence và trạng thái/IDs; không đưa credential vào metadata, caption, notification, log, metrics hoặc admin DTO. Recreate từ encrypted fulfillment khi cần; không cache plaintext lâu dài. AES và owner AAD không đổi. Bộ gom rác JS không đảm bảo xóa vật lý tức thì khỏi RAM.

Frontend handoff: API PATCH catalog hiện tại nhận usageInstructions/warrantyPolicy là string <=10000 hoặc null, cùng version optimistic lock; GET DTO trả hai field này. Không đổi route/auth. UI hiện chưa có control riêng; frontend có thể thêm textarea sau. Null/empty ẩn section. Description vẫn dùng control hiện có và audit duyệt. Supplier sync không ghi hai field mới. Metadata snapshot áp dụng đơn được tạo sau chỉnh sửa.
