# PhoStore — Danh mục Tiêu đề, Preheader & Biến Template Supabase Auth

Tài liệu này định nghĩa chính xác tiêu đề (Subject), văn bản xem trước (Preheader), nút kêu gọi hành động (CTA), loại template trong Supabase Dashboard, cùng các biến Go Template chuẩn được áp dụng cho từng email giao dịch của thương hiệu PhoStore.

---

## 1. Bảng tra cứu tổng hợp Email Templates

| Template | Loại Supabase Auth | Trạng thái dự án | Subject (Tiêu đề email) | Preheader (Xem trước hộp thư) | CTA chính | Biến Go Template sử dụng |
|---|---|---|---|---|---|---|
| **Confirm sign up** | `Confirm sign up` (Confirmation) | **Bắt buộc / Active** (Customer Signup) | `PhoStore — Xác nhận địa chỉ email` | Cảm ơn bạn đã đăng ký tài khoản PhoStore. Vui lòng xác nhận email để kích hoạt tài khoản của bạn. | `Xác nhận email` | `{{ .Email }}`, `{{ .ConfirmationURL }}` |
| **Reset password** | `Reset password` (Recovery) | **Bắt buộc / Active** (Forgot Password) | `PhoStore — Đặt lại mật khẩu` | Yêu cầu đặt lại mật khẩu cho tài khoản PhoStore. Nhấn vào liên kết để tạo mật khẩu mới an toàn. | `Đặt lại mật khẩu` | `{{ .Email }}`, `{{ .ConfirmationURL }}` |
| **Change email** | `Change email address` (Email change) | **Bắt buộc / Ready** (Security update) | `PhoStore — Xác nhận thay đổi email` | Xác nhận cập nhật địa chỉ email mới cho tài khoản PhoStore của bạn. | `Xác nhận thay đổi` | `{{ .NewEmail }}`, `{{ .ConfirmationURL }}` |
| **Magic link** | `Magic link` | **Tùy chọn / NOT ENABLED** (Customer dùng mật khẩu & Telegram OIDC) | `PhoStore — Đăng nhập bằng liên kết một lần` | Nhấn vào liên kết để đăng nhập nhanh chóng và bảo mật vào tài khoản PhoStore của bạn. | `Đăng nhập ngay` | `{{ .Email }}`, `{{ .ConfirmationURL }}` |
| **Invite user** | `Invite user` | **Tùy chọn / NOT ENABLED** (Dành cho Quản trị viên/Operator onboarding) | `PhoStore — Lời mời tham gia hệ thống` | Bạn nhận được lời mời tham gia hệ thống PhoStore. Nhấn vào liên kết để hoàn tất thiết lập tài khoản. | `Chấp nhận lời mời` | `{{ .Email }}`, `{{ .ConfirmationURL }}` |
| **Reauthentication** | `Reauthentication` | **Tùy chọn / NOT ENABLED** (Sudo-mode / OTP nhạy cảm) | `PhoStore — Mã xác thực bảo mật` | Mã xác thực bảo mật tài khoản PhoStore của bạn. Sử dụng mã này để xác nhận thao tác. | Hiển thị mã số OTP (6 chữ số) | `{{ .Email }}`, `{{ .Token }}` |

---

## 2. Chi tiết từng loại Email & Chiến lược nội dung (Copywriting)

### 2.1. Confirm sign up (Xác nhận đăng ký)
- **File:** `confirm-signup.html`
- **Mục đích:** Kích hoạt tài khoản người dùng sau khi hoàn tất form đăng ký tại `/register`.
- **Subject:** `PhoStore — Xác nhận địa chỉ email`
- **Preheader:** `Cảm ơn bạn đã đăng ký tài khoản PhoStore. Vui lòng xác nhận email để kích hoạt tài khoản của bạn.`
- **Heading:** `Xác nhận địa chỉ email`
- **Nội dung:** Nhắc nhở người dùng vừa tạo tài khoản bằng địa chỉ `{{ .Email }}` trên hệ thống PhoStore và hướng dẫn nhấn nút kích hoạt.
- **Hành động chính:** Nút `Xác nhận email` liên kết tới `{{ .ConfirmationURL }}`.
- **Fallback link:** Dẫn đầy đủ chuỗi URL `{{ .ConfirmationURL }}` trong ô mã màu nhạt dự phòng trường hợp ứng dụng mail chặn nút click.
- **Lưu ý an toàn:** Nhắc nhở nếu không thực hiện đăng ký thì có thể an tâm bỏ qua.

### 2.2. Reset password (Khôi phục mật khẩu)
- **File:** `reset-password.html`
- **Mục đích:** Gửi liên kết tạo mật khẩu mới khi khách hàng nhấn quên mật khẩu tại `/forgot-password`.
- **Subject:** `PhoStore — Đặt lại mật khẩu`
- **Preheader:** `Yêu cầu đặt lại mật khẩu cho tài khoản PhoStore. Nhấn vào liên kết để tạo mật khẩu mới an toàn.`
- **Heading:** `Đặt lại mật khẩu`
- **Nội dung:** Thông báo hệ thống nhận được yêu cầu đặt lại mật khẩu cho email `{{ .Email }}`. Giữ văn phong trung lập, không khẳng định tài khoản có tồn tại đối với bên thứ ba nhằm tuân thủ bảo mật thông tin tài khoản.
- **Hành động chính:** Nút `Đặt lại mật khẩu` liên kết tới `{{ .ConfirmationURL }}`.
- **Fallback link:** Chuỗi URL text `{{ .ConfirmationURL }}`.
- **Lưu ý an toàn:** Khẳng định nếu không yêu cầu thì mật khẩu hiện tại vẫn được bảo mật an toàn.

### 2.3. Change email address (Đổi địa chỉ email)
- **File:** `change-email.html`
- **Mục đích:** Xác minh việc cập nhật địa chỉ hòm thư mới cho tài khoản khách hàng.
- **Subject:** `PhoStore — Xác nhận thay đổi email`
- **Preheader:** `Xác nhận cập nhật địa chỉ email mới cho tài khoản PhoStore của bạn.`
- **Heading:** `Xác nhận thay đổi email`
- **Nội dung:** Thông báo rõ địa chỉ email mới được yêu cầu cập nhật là `{{ .NewEmail }}`.
- **Hành động chính:** Nút `Xác nhận thay đổi` liên kết tới `{{ .ConfirmationURL }}`.
- **Fallback link:** Chuỗi URL text `{{ .ConfirmationURL }}`.
- **Lưu ý bảo mật:** Nếu người dùng không thực hiện đổi email, đây có thể là dấu hiệu tài khoản bị xâm nhập; cảnh báo đổi mật khẩu ngay lập tức.

### 2.4. Magic link (Liên kết đăng nhập một lần)
- **File:** `magic-link.html`
- **Mục đích:** Đăng nhập không cần mật khẩu (Passwordless sign-in).
- **Trạng thái:** `OPTIONAL / NOT ENABLED` (PhoStore Customer surface sử dụng phương thức Email/Password có xác thực mã hóa PKCE và Telegram OIDC).
- **Subject:** `PhoStore — Đăng nhập bằng liên kết một lần`
- **Preheader:** `Nhấn vào liên kết để đăng nhập nhanh chóng và bảo mật vào tài khoản PhoStore của bạn.`
- **Hành động chính:** Nút `Đăng nhập ngay` liên kết tới `{{ .ConfirmationURL }}`.

### 2.5. Invite user (Lời mời tham gia hệ thống)
- **File:** `invite-user.html`
- **Mục đích:** Mời thành viên tham gia quản trị hoặc vận hành nội bộ qua bảng điều khiển.
- **Trạng thái:** `OPTIONAL / NOT ENABLED` (Thường sử dụng cho quy trình onboarding nhân sự hoặc operator).
- **Subject:** `PhoStore — Lời mời tham gia hệ thống`
- **Preheader:** `Bạn nhận được lời mời tham gia hệ thống PhoStore. Nhấn vào liên kết để hoàn tất thiết lập tài khoản.`
- **Hành động chính:** Nút `Chấp nhận lời mời` liên kết tới `{{ .ConfirmationURL }}`.

### 2.6. Reauthentication (Xác thực lại qua OTP)
- **File:** `reauthentication.html`
- **Mục đích:** Xác minh bước 2 (Sudo mode) khi thực hiện hành động nhạy cảm trong hệ thống.
- **Trạng thái:** `OPTIONAL / NOT ENABLED` (PhoStore hiện tại sử dụng cơ chế bảo vệ phiên CSRF Token + AES-256 session token).
- **Subject:** `PhoStore — Mã xác thực bảo mật`
- **Preheader:** `Mã xác thực bảo mật tài khoản PhoStore của bạn. Sử dụng mã này để xác nhận thao tác.`
- **Đặc điểm:** Không dùng nút link bấm, hiển thị trực tiếp mã 6 chữ số `{{ .Token }}` nổi bật với font Monospace dạng số lớn.

---

## 3. Cơ chế Kỹ thuật Preheader chống tràn văn bản (Anti-Bleed Spacer)

Trong các trình duyệt email hiện đại (Gmail, Apple Mail, Outlook), nếu đoạn Preheader quá ngắn, trình duyệt mail sẽ tự động lấy các đoạn chữ đầu tiên trong phần thân email (body text) để điền vào khoảng trống còn lại trên dòng xem trước hộp thư đến.

Để kiểm soát 100% dòng xem trước và ngăn chặn chữ trong email bị lộ ra ngoài, tất cả template HTML đều sử dụng kỹ thuật chuỗi ký tự ẩn Zero-Width Non-Joiner (`&zwnj;`) kết hợp Non-Breaking Space (`&nbsp;` / `&#8199;` / `&shy;`):

```html
<div style="display: none; font-size: 1px; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden; mso-hide: all;">
  Cảm ơn bạn đã đăng ký tài khoản PhoStore. Vui lòng xác nhận email để kích hoạt tài khoản của bạn.
  &#847; &zwnj; &nbsp; &#8199; &shy; &#847; &zwnj; &nbsp; &#8199; &shy; &#847; &zwnj; &nbsp; &#8199; &shy; &#847; &zwnj; &nbsp; &#8199; &shy;
</div>
```

Đoạn mã này đảm bảo hộp thư đến hiển thị sạch sẽ, chính xác từng câu chữ thương hiệu PhoStore trên cả thiết bị di động lẫn máy tính để bàn.
