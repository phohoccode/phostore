# PhoStore — Email Template QA & Testing Matrix

Báo cáo kiểm thử chất lượng giao diện, cấu trúc mã nguồn, độ tương thích và các kịch bản thực tế cho bộ Email Templates của PhoStore.

---

## 1. Tóm tắt Trạng thái Kiểm thử (QA Summary)

| Hạng mục kiểm tra | Trạng thái | Ghi chú & Bằng chứng |
|---|---|---|
| **Cú pháp Go Templates Supabase** | **PASS** | Đã kiểm tra tự động bằng Node.js script. Tất cả 6 template chỉ sử dụng các biến chuẩn: `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .NewEmail }}`, `{{ .Token }}`. Không có biến lạ hoặc biến chưa kiểm chứng. |
| **Không có dữ liệu mẫu rò rỉ trong file Prod** | **PASS** | Đã xác minh tự động: 0 file production nào chứa `example.com`, `mock_`, hoặc URL demo. |
| **Bản xem trước an toàn (Preview Artifacts)** | **PASS** | 6 file preview độc lập chứa URL demo an toàn, không chứa biến template chưa render. |
| **Cấu trúc HTML Email & Tương thích Client** | **PASS** | Sử dụng 100% HTML Tables, inline CSS, thuộc tính `role="presentation"`, không dùng Flexbox/Grid runtime, không dùng JavaScript, không dùng Form, không dùng External Webfonts. |
| **Đáp ứng kích thước màn hình Mobile (320px - 390px)** | **PASS** | Khung container tối đa 560px, padding co giãn qua media query, nút CTA tối thiểu 48px, cỡ chữ chuẩn 15px/16px không tràn ngang. |
| **Dự phòng liên kết thuần văn bản (Fallback link)** | **PASS** | Toàn bộ các template có CTA đều có khung fallback text link với `word-break: break-all;` trong khối viền chuyên biệt. |
| **Nhận diện thương hiệu & Ngôn ngữ tiếng Việt** | **PASS** | Đúng tông màu xanh thương hiệu `#35977D`, wordmark text không lệ thuộc ảnh bên ngoài, ngôn ngữ tiếng Việt tự nhiên, không có banner kỹ thuật hay dấu ấn "Powered by Supabase". |
| **Gửi email thử nghiệm từ Supabase Hosted thật** | **NOT RUN** | Cần tài khoản quản trị viên đăng nhập vào Supabase Dashboard và kích hoạt thủ công. Agent tuân thủ nghiêm ngặt nguyên tắc không tự ý truy cập hoặc can thiệp dịch vụ production. |
| **Kiểm tra hiển thị hộp thư Gmail / Outlook thật** | **BLOCKED** | Phụ thuộc vào việc cấu hình template lên Supabase và có tài khoản test trên môi trường staging/production. |

---

## 2. Chi tiết Từng Hạng mục Kiểm thử Kỹ thuật

### 2.1. Kiểm tra Cú pháp Biến Go Template (Static Syntax Audit)
- **Phương pháp:** Phân tích mã nguồn tĩnh bằng Node.js regex matcher trên thư mục `docs/email-templates/phostore/`.
- **Kết quả:**
  ```text
  [PASS] confirm-signup.html: ['{{ .Email }}', '{{ .ConfirmationURL }}']
  [PASS] reset-password.html: ['{{ .Email }}', '{{ .ConfirmationURL }}']
  [PASS] change-email.html:   ['{{ .NewEmail }}', '{{ .ConfirmationURL }}']
  [PASS] magic-link.html:     ['{{ .Email }}', '{{ .ConfirmationURL }}']
  [PASS] invite-user.html:    ['{{ .Email }}', '{{ .ConfirmationURL }}']
  [PASS] reauthentication.html: ['{{ .Email }}', '{{ .Token }}']
  ```
- **Đánh giá:** Tuyệt đối khớp với đặc tả của GoTrue / Supabase Auth. Không có biến giả định hoặc sai định dạng.

### 2.2. Kiểm tra Tránh Rò rỉ Dữ liệu Nhạy cảm & Mã Demo
- **Phương pháp:** Quét toàn bộ file production tìm kiếm chuỗi ký tự nhạy cảm (`mock_`, `localhost`, `example.com`, `admin`, mật khẩu mẫu).
- **Kết quả:** **PASS**. Mọi URL trong template production đều là biến chuẩn `{{ .ConfirmationURL }}` hoặc website công khai `https://phostore.shop`.

### 2.3. Kiểm tra Độ Tương Thích Trình Xem Email (Client Compatibility)
- **Outlook (2016, 2019, 365 Desktop Windows):**
  - Đã tích hợp khối MSO DPI scaling (`PixelsPerInch: 96`).
  - Nút bấm sử dụng bảng Table có `bgcolor="#35977D"` và thẻ `<a>` có padding đầy đủ, đảm bảo màu nền nút không bị biến mất trên engine Word của Outlook.
- **Gmail (Web, iOS, Android):**
  - Mọi CSS quan trọng đều được viết dạng **Inline Styles**.
  - Không bị phụ thuộc vào thẻ `<style>` trong `<head>` (đề phòng Gmail App cắt bỏ thẻ style khi đọc qua giao diện POP/IMAP).
  - Có preheader ẩn kèm chuỗi ký tự chống tràn body text.
- **Apple Mail (macOS, iOS):**
  - Bật `<meta name="x-apple-disable-message-reformatting" />` để giữ nguyên tỷ lệ bảng đã thiết kế.
  - Phông chữ hệ thống tiêu chuẩn (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`) hiển thị sắc nét với font San Francisco của Apple.

### 2.4. Kiểm tra Độ Thân Thiện Trên Thiết Bị Di Động (Mobile Touch Targets)
- Chiều rộng vùng bấm nút CTA: Chiều cao tối thiểu 48px (đạt tiêu chuẩn Accessibility tối thiểu 44x44px của WCAG 2.1).
- Chế độ hiển thị trên màn hình nhỏ (320px - 390px):
  - Container email chuyển sang `width: 100% !important;`.
  - Padding trong card giảm từ 36px xuống 20px để tiết kiệm không gian và tránh co cụm nội dung.
  - Chữ và liên kết dài đều có thuộc tính `word-break: break-all;` để ngăn chặn hiện tượng vỡ giao diện hoặc thanh cuộn ngang khó chịu.

---

## 3. Phân tích Rủi ro Kỹ thuật & Khuyến nghị Backend

### 3.1. Rủi ro Link Prefetching (Bot quét link email)
- **Hiện tượng:** Một số hệ thống quét mã độc email doanh nghiệp (như Microsoft Defender Safe Links, công cụ bảo mật quét mail công ty) có thể tự động gửi HTTP GET request đến các link xuất hiện trong thư đến trước khi người dùng thực sự mở thư.
- **Ảnh hưởng với PhoStore:**
  - Route xác thực của PhoStore là `/auth/callback?code=...&state=...&provider=signup|recovery`.
  - Nếu Supabase verify URL kích hoạt và chuyển tiếp mã code một lần đến `/auth/callback`, và một bot mạng vô tình thực hiện GET request và làm tiêu thụ token state trong database (`consumeAuthState`), khi người dùng thật nhấn vào link, họ có thể nhận được thông báo lỗi `AUTH_STATE_INVALID`.
- **Khuyến nghị Backend Review:**
  - Hiện tại, PhoStore sử dụng flow PKCE tiêu chuẩn của Supabase Auth với thời hạn state là 24h (cho signup) và 15 phút (cho recovery).
  - Nếu trong tương lai ghi nhận phản ánh từ khách hàng dùng mail doanh nghiệp về việc link bị hết hạn ngay khi mở, nhóm backend có thể cân nhắc triển khai trang đệm trung gian (Verification Landing Page) với một nút bấm "Xác nhận ngay" trên trang web trước khi gọi API đổi mã xác thực, nhằm triệt tiêu hoàn toàn rủi ro prefetch.

### 3.2. Rủi ro Redirect URL Configuration
- **Hiện tượng:** Nếu Supabase Dashboard chưa đưa `https://phostore.shop/auth/callback` vào mục **Redirect URLs**, Supabase Auth sẽ từ chối chuyển tiếp và quay về Site URL mặc định, dẫn đến lỗi xác thực.
- **Biện pháp:** Luôn kiểm tra kỹ mục **Authentication &rarr; URL Configuration** theo hướng dẫn tại [SUPABASE_SETUP_GUIDE.md](file:///e:/Project/phohoccodeshop_bot/docs/email-templates/phostore/SUPABASE_SETUP_GUIDE.md).

---

## 4. Kế hoạch Kiểm thử Người dùng Cuối (Test Playbook khi có môi trường)

Khi quản trị viên triển khai lên hệ thống test/staging, cần thực hiện checklist sau với tài khoản thử nghiệm:
1. [ ] Đăng ký tài khoản mới bằng hòm thư Gmail thử nghiệm tại `/register`.
2. [ ] Kiểm tra hộp thư đến Gmail (cả trên máy tính và ứng dụng điện thoại):
   - [ ] Tiêu đề thư hiển thị đúng: `PhoStore — Xác nhận địa chỉ email`.
   - [ ] Tên người gửi và địa chỉ người gửi (kiểm tra From header).
   - [ ] Giao diện email hiển thị đủ card trắng, viền rõ, logo text PhoStore, nút màu xanh ngọc bích `#35977D`.
   - [ ] Nhấn nút "Xác nhận email": Kiểm tra trình duyệt mở ra và điều hướng về `https://phostore.shop/account` với phiên đăng nhập hợp lệ.
3. [ ] Thử nghiệm yêu cầu Quên mật khẩu tại `/forgot-password`:
   - [ ] Nhận email `PhoStore — Đặt lại mật khẩu`.
   - [ ] Nhấn nút: Chuyển hướng về `/reset-password` và cập nhật mật khẩu mới thành công.
