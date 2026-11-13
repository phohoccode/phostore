# PhoStore — Hướng dẫn Cấu hình Supabase Auth Email Templates & Custom SMTP

Tài liệu hướng dẫn dành riêng cho Quản trị viên/DevOps PhoStore để triển khai các template email HTML vào hệ thống Supabase Auth, thiết lập địa chỉ người gửi theo tên miền thương hiệu, và quy trình sao lưu / hoàn tác an toàn.

---

## 1. Phân định Hiện trạng Hạ tầng PhoStore

Qua audit codebase dự án:
- Dự án PhoStore kết nối trực tiếp đến **Hosted Supabase Project** (thể hiện qua biến môi trường `SUPABASE_URL=https://<project-id>.supabase.co`).
- Repository **không quản lý file `supabase/config.toml`** cho email templates cục bộ.
- Do đó, việc cập nhật template bắt buộc được thực hiện thông qua **Supabase Dashboard** (hoặc gọi qua Management API nếu có CI/CD chuyên dụng).
- Các file HTML trong thư mục `docs/email-templates/phostore/` là các artifacts độc lập, sẵn sàng copy/paste trực tiếp vào giao diện Supabase.

---

## 2. Quy trình Cập nhật Template trên Supabase Dashboard

### Bước 1: Sao lưu (Backup) các template hiện tại
Trước khi thay đổi bất kỳ nội dung nào:
1. Đăng nhập vào [Supabase Dashboard](https://supabase.com/dashboard).
2. Chọn dự án PhoStore tương ứng (Production hoặc Staging).
3. Vào menu thanh bên: **Authentication** &rarr; **Email Templates**.
4. Lần lượt mở từng template:
   - **Confirm sign up**
   - **Reset password**
   - **Change email address**
5. Sao chép toàn bộ phần **Subject** và mã **Body (HTML)** hiện tại, lưu vào một file dự phòng cá nhân (ví dụ: `backup_supabase_templates_YYYYMMDD.txt`).

> [!NOTE]
> Nút **Reset to default** trong Supabase Dashboard chỉ khôi phục về mẫu mặc định tiếng Anh ban đầu của Supabase, không khôi phục được các chỉnh sửa riêng trước đó nếu chưa lưu.

---

### Bước 2: Dán mã HTML và Cập nhật Subject cho từng Template

Vào **Authentication** &rarr; **Email Templates**:

#### 1. Confirm sign up (Xác nhận đăng ký)
- **Email Subject:** Dán chính xác:
  ```text
  PhoStore — Xác nhận địa chỉ email
  ```
- **Body:**
  - Mở file `docs/email-templates/phostore/confirm-signup.html`.
  - Chọn toàn bộ nội dung (`Ctrl+A` / `Cmd+A`), sao chép (`Ctrl+C`).
  - Xóa sạch nội dung cũ trong khung editor của Supabase, dán (`Ctrl+V`) mã mới vào.
- Nhấn **Save**.

#### 2. Reset password (Đặt lại mật khẩu)
- **Email Subject:** Dán chính xác:
  ```text
  PhoStore — Đặt lại mật khẩu
  ```
- **Body:**
  - Mở file `docs/email-templates/phostore/reset-password.html`.
  - Sao chép toàn bộ mã HTML và dán vào khung editor.
- Nhấn **Save**.

#### 3. Change email address (Đổi địa chỉ email)
- **Email Subject:** Dán chính xác:
  ```text
  PhoStore — Xác nhận thay đổi email
  ```
- **Body:**
  - Mở file `docs/email-templates/phostore/change-email.html`.
  - Sao chép toàn bộ mã HTML và dán vào khung editor.
- Nhấn **Save**.

*(Nếu trong tương lai hệ thống kích hoạt Magic Link, Invite User hoặc Reauthentication, thực hiện tương tự với các file `magic-link.html`, `invite-user.html`, `reauthentication.html`).*

---

## 3. Cấu hình Redirect URLs & Allowlist Bảo mật

Dự án PhoStore xử lý email verification thông qua route PKCE:
`/auth/callback?code=...&state=...&provider=signup|recovery`

Để liên kết xác nhận hoạt động chính xác sau khi nhấn trong email:
1. Vào **Authentication** &rarr; **URL Configuration**.
2. **Site URL:**
   - Đặt là: `https://phostore.shop` (hoặc URL môi trường tương ứng).
3. **Redirect URLs (Allowlist):** Bắt buộc phải có các mục sau:
   - `https://phostore.shop/auth/callback`
   - `https://phostore.shop/**`
   - *(Dành cho dev cục bộ nếu kiểm thử):* `http://localhost:3000/auth/callback` và `http://localhost:3000/**`
4. Nhấn **Save**.

---

## 4. Phân tách Template HTML và Cấu hình Người gửi (Custom SMTP)

> [!IMPORTANT]
> **Điểm mấu chốt:** Việc chỉnh sửa HTML Email Template chỉ thay đổi nội dung hiển thị bên trong bức thư. Nó **KHÔNG THỂ** thay đổi địa chỉ hòm thư người gửi (`From: ...`).

### Hiện trạng khi chưa cài SMTP riêng:
- Supabase gửi thư qua hạ tầng mặc định: `noreply@mail.app.supabase.io`.
- Tên người gửi mặc định thường là `Supabase Auth` hoặc tên project.
- **Giới hạn tỷ lệ (Rate limit):** Gói miễn phí (Free Tier) của Supabase giới hạn gửi tối đa **30 email / giờ**, không đảm bảo độ tin cậy và khả năng vào Inbox (dễ bị Gmail/Outlook gắn nhãn Spam/Promotions).
- Một số tài khoản Supabase Free có thể hạn chế việc chỉnh sửa HTML template nếu không kích hoạt Custom SMTP.

### Hướng dẫn Cấu hình Custom SMTP (Tên miền `@phostore.shop`):
Để email gửi đi hiển thị chuyên nghiệp:
`From: PhoStore <no-reply@phostore.shop>`

1. **Chuẩn bị nhà cung cấp dịch vụ gửi mail giao dịch (Transactional Email Provider):**
   - Khuyến nghị: **Resend**, **SendGrid**, **Postmark**, hoặc **AWS SES**.
2. **Thiết lập bản ghi DNS cho tên miền `phostore.shop`:**
   - **SPF:** Thêm `include:...` của nhà cung cấp vào bản ghi TXT:
     ```text
     v=spf1 include:_spf.resend.com ~all
     ```
   - **DKIM:** Thêm bản ghi CNAME hoặc TXT theo chỉ dẫn của provider để ký số cryptographic mail.
   - **DMARC:** Thêm bản ghi TXT tại `_dmarc.phostore.shop`:
     ```text
     v=DMARC1; p=quarantine; rua=mailto:dmarc-reports@phostore.shop; pct=100
     ```
3. **Khai báo thông số vào Supabase Dashboard:**
   - Vào **Authentication** &rarr; **SMTP Settings**.
   - Bật toggle **Enable Custom SMTP**.
   - **Sender email:** `no-reply@phostore.shop`
   - **Sender name:** `PhoStore`
   - **Host:** Máy chủ SMTP của nhà cung cấp (ví dụ: `smtp.resend.com` / `smtp.sendgrid.net`).
   - **Port:** `587` (hoặc `465` với SSL).
   - **Username & Password:** Khai báo API Key / Token của provider.
   - Nhấn **Save**.

---

## 5. Hướng dẫn Dành cho Local Supabase CLI (Nếu chuyển đổi trong tương lai)

Nếu nhóm phát triển quyết định chuyển sang quản lý template dạng code bằng `supabase/config.toml`:
1. Trong file `supabase/config.toml`, cấu hình đường dẫn template:
   ```toml
   [auth.email.template.confirmation]
   subject = "PhoStore — Xác nhận địa chỉ email"
   content_path = "./docs/email-templates/phostore/confirm-signup.html"

   [auth.email.template.recovery]
   subject = "PhoStore — Đặt lại mật khẩu"
   content_path = "./docs/email-templates/phostore/reset-password.html"

   [auth.email.template.email_change]
   subject = "PhoStore — Xác nhận thay đổi email"
   content_path = "./docs/email-templates/phostore/change-email.html"
   ```
2. Lưu ý: Cấu hình `config.toml` chỉ áp dụng khi chạy `supabase start` cục bộ, không tự động đồng bộ lên Hosted Supabase Production trừ khi dùng lệnh `supabase config push` hoặc đồng bộ thủ công.

---

## 6. Kế hoạch Hoàn tác (Rollback Playbook)

Nếu sau khi áp dụng template mới phát hiện hiển thị không như ý trên thiết bị đặc thù hoặc có sự cố ngoài dự kiến:
1. Mở file sao lưu `backup_supabase_templates_YYYYMMDD.txt` đã tạo ở Bước 1.
2. Truy cập **Authentication** &rarr; **Email Templates**.
3. Dán lại nội dung cũ và lưu lại.
4. Thời gian hoàn tác: Dưới 60 giây, không ảnh hưởng tới dữ liệu phiên người dùng trong database.
