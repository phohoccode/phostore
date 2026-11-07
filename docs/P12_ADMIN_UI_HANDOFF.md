# P12 — Admin UI Cấu hình Câu chữ & Mô tả Command Telegram Bot (Handoff Report)

- **Người thực hiện:** Gemini (Next.js Admin Dashboard UI/UX)
- **Ngày hoàn thành:** 07/11/2026
- **Tham chiếu hợp đồng backend:** [P12_BOT_CONTENT_ADMIN_CONTRACT.md](file:///E:/phohoccodeshop_bot/docs/P12_BOT_CONTENT_ADMIN_CONTRACT.md)
- **Tình trạng tích hợp:** **HOÀN TOÀN TÍCH HỢP & PASS TẤT CẢ QUALITY GATES**

---

## 1. Tổng quan & Vị trí Route

Giao diện quản lý nội dung và menu bot Telegram được tích hợp hài hòa vào khu vực **Cài đặt Hệ thống** hiện có mà không làm thay đổi navigation sidebar toàn app:

- **Route chính:**
  - `/settings` (có thanh chuyển Tab mượt mà: `[⚙️ Tham số Hệ thống]` và `[🤖 Nội dung Bot Telegram]`).
  - `/settings?tab=bot-content` (hỗ trợ điều hướng trực tiếp bằng URL query param).
  - `/settings/bot-content` (sub-route chuyên biệt tải trực tiếp giao diện quản lý Bot Content).

---

## 2. Các Thành phần Giao diện & Trải nghiệm Người dùng

Tất cả component được xây dựng theo kiến trúc modular tại `apps/admin/src/components/bot-content/`:

### 2.1. Thẻ Đồng bộ Menu Telegram (`BotSyncCard.tsx`)
- **Phân biệt rành mạch giữa 2 thao tác:**
  - **Lưu nội dung (DB):** Lưu câu chữ và mô tả lệnh vào PostgreSQL. Bot tự động đọc qua cache 15 giây mà không cần khởi động lại.
  - **Đồng bộ menu Telegram (`setMyCommands`):** Gửi 9 lệnh và mô tả cập nhật lên API Telegram để ứng dụng Telegram cập nhật danh sách gợi ý khi người dùng gõ `/`.
- **Hiển thị trạng thái Sync thời gian thực:**
  - `SYNCED`: Huy hiệu xanh lá "Đã đồng bộ", hiển thị thời gian kiểm tra gần nhất (`checkedAt` định dạng ICT).
  - `FAILED`: Huy hiệu đỏ "Đồng bộ thất bại", giải thích mã lỗi từ Telegram và cung cấp nút thử lại.
  - `UNKNOWN`: Huy hiệu xám "Chưa đồng bộ".
- **Hành động:** Nút "Đồng bộ menu Telegram" với animation spinner và kiểm tra quyền `OWNER`.

### 2.2. Khu vực Quản lý Lệnh Bot (`BotCommandsSection.tsx`)
- Danh sách đúng **9 lệnh điều hướng** do backend registry quản lý:
  - `/start` — Trang chủ
  - `/menu` — Menu cửa hàng
  - `/danhmuc` — Danh mục sản phẩm
  - `/donhang` — Đơn hàng của tôi
  - `/orders` — Tra cứu đơn hàng
  - `/support` — Hỗ trợ khách hàng
  - `/paysupport` — Hỗ trợ thanh toán
  - `/help` — Hướng dẫn sử dụng
  - `/terms` — Điều khoản cửa hàng
- **Quy tắc an toàn:**
  - Tên lệnh là **chỉ đọc (read-only)**, không cho phép thêm lệnh tùy tiện.
  - Các lệnh đã ngừng sử dụng (`/nap`, `/sodu`) được nêu rõ đã loại bỏ khỏi scope.
  - Mô tả cho phép chỉnh sửa, đếm ký tự thời gian thực (`X / 256`).
  - Validation client-side tức thì: ngăn chặn ký tự xuống dòng `\n`, thẻ HTML `<` `>`, ký tự điều khiển bidi.
  - Nút "Xem trước" (Preview) và "Khôi phục" (Reset) riêng cho từng lệnh.

### 2.3. Khu vực Tin nhắn & Câu chữ (`BotMessagesSection.tsx`)
- Phân loại 23 trường nội dung thành 5 nhóm trực quan:
  1. 🏪 **Chào mừng & Tên Shop:** `store.name`, `welcome.title`, `welcome.body`
  2. 🔘 **Nhãn nút bấm Menu:** `menu.productsLabel`, `menu.ordersLabel`, `menu.supportLabel`, `menu.helpLabel`, `menu.homeLabel`
  3. 📦 **Đơn hàng & Tra cứu:** `orders.title`, `orders.openLabel`, `orders.empty`, `orders.footer`, `orders.pendingHint`, `orders.deliveredHint`
  4. 💬 **Hỗ trợ, Hướng dẫn & Điều khoản:** `support.title`, `support.paymentTitle`, `support.instructions`, `help.body`, `terms.body`
  5. ⚠️ **Thông báo trống & Lỗi giao diện:** `catalog.empty`, `errors.generic`, `errors.stale`, `errors.draftExpired`
- **Bộ lọc danh mục & Tìm kiếm nhanh:** Tìm kiếm tức thì theo từ khóa, tên trường hoặc mã key.
- **Trường nhập liệu & Kiểm tra an toàn:**
  - Ô nhập đơn dòng hoặc đa dòng (textarea) co giãn phù hợp với độ dài tối đa.
  - Đếm ký tự `X / maxLength` cảnh báo màu vàng khi gần chạm giới hạn, màu đỏ khi vượt quá.
  - Badge biến hỗ trợ: Hiển thị biến `{storeName}` và cảnh báo ngay nếu thiếu hoặc sai cú pháp.
  - Trạng thái `Mặc định` vs `Đã tùy chỉnh` và tag `Chưa lưu`.

### 2.4. Bản xem trước Minh họa (`BotPreviewModal.tsx`)
- Mô phỏng khung chat Telegram chân thực (bong bóng tin nhắn, bot avatar, nhãn ứng dụng Telegram).
- Nhãn cảnh báo nổi bật: `⚠️ BẢN XEM TRƯỚC MINH HỌA — Dữ liệu giả lập chỉ dùng để kiểm tra bố cục hiển thị.`
- Gọi API `/api/admin/bot-content/preview` xác thực định dạng plain text và thay thế biến `{storeName}` an toàn (không hiển thị như đơn hàng thật).

### 2.5. Hộp thoại Khôi phục Mặc định (`BotResetDialog.tsx`)
- Hộp thoại xác nhận an toàn trước khi khôi phục giá trị mặc định của trường (hoặc toàn bộ trường).
- Gửi payload `{ revision, keys, confirm: true }` đến endpoint `/api/admin/bot-content/reset`.

### 2.6. Thanh Lưu Thay đổi & Xử lý Xung đột (`BotContentManager.tsx`)
- **Thanh lưu nổi cố định (Sticky Bottom Bar):** Chỉ xuất hiện khi có thay đổi chưa lưu (`hasUnsavedChanges`), hiển thị số lượng mục đã chỉnh sửa, nút "Hủy tất cả" và "Lưu nội dung".
- **Cảnh báo rời trang:** Tự động lắng nghe `beforeunload` khi có thay đổi chưa lưu.
- **Xử lý xung đột phiên bản (HTTP 409):** Bắt lỗi `BOT_CONTENT_REVISION_CONFLICT`, hiển thị banner đỏ thông báo dữ liệu đã được cập nhật bởi phiên khác kèm nút "Tải lại dữ liệu" để tránh ghi đè dữ liệu.
- **Kiểm soát phân quyền (RBAC):** Chỉ tài khoản có vai trò `OWNER` mới có quyền Lưu, Khôi phục và Đồng bộ. Các tài khoản khác chỉ xem cấu hình ở chế độ chỉ đọc.

---

## 3. Endpoints BFF Đã Tích hợp

| Endpoint | Method | Trạng thái tích hợp | Chức năng |
|---|---|---|---|
| `/api/admin/bot-content` | GET | ĐÃ TÍCH HỢP | Tải danh sách 32 trường, giá trị hiện tại, giá trị mặc định và revision |
| `/api/admin/bot-content` | PATCH | ĐÃ TÍCH HỢP | Lưu các giá trị đã chỉnh sửa với optimistic revision check |
| `/api/admin/bot-content/reset` | POST | ĐÃ TÍCH HỢP | Khôi phục mặc định các keys đã chọn với `confirm: true` |
| `/api/admin/bot-content/preview` | POST | ĐÃ TÍCH HỢP | Tạo bản xem trước minh họa từ backend |
| `/api/admin/bot-commands` | GET | ĐÃ TÍCH HỢP | Đọc danh sách lệnh Telegram và trạng thái sync |
| `/api/admin/bot-commands/sync` | POST | ĐÃ TÍCH HỢP | Gọi `setMyCommands` đồng bộ lên Telegram API |

---

## 4. Kết quả Kiểm thử & Quality Gates

### 4.1. TypeScript Typecheck
- `pnpm --filter @sumistore/admin typecheck` -> **PASS (0 errors)**
- `pnpm typecheck` (Toàn bộ 16 packages) -> **PASS (0 errors)**

### 4.2. Lint
- `pnpm --filter @sumistore/admin lint` -> **PASS (0 warnings, 0 errors)**
- `pnpm lint` (Toàn bộ workspace) -> **PASS (0 errors)**

### 4.3. Unit & Integration Tests
- `apps/admin/__tests__/bot-content-ui.test.ts` -> **PASS (6/6 tests)**
- `apps/admin/__tests__/*.test.ts` -> **PASS (69/69 tests)**
- Toàn bộ monorepo test suite (API, Bot, Customer, Admin, Admin-Server) -> **PASS (167/167 tests)**:
  - `@sumistore/admin`: 69/69 PASS
  - `@sumistore/api`: 39/39 PASS
  - `@sumistore/bot`: 39/39 PASS
  - `@sumistore/customer`: 9/9 PASS
  - `@sumistore/admin-server`: 11/11 PASS

### 4.4. Next.js Production Build
- `pnpm --filter @sumistore/admin build` -> **PASS (Code 0)**
  - Route `/settings`: 4.35 kB JS
  - Route `/settings/bot-content`: 676 B JS

### 4.5. Playwright E2E Browser Test (`tests/p12-browser.mjs`)
- Kịch bản chạy thực tế qua Chromium headless: **PASS**
  1. Đăng nhập với quyền `OWNER`.
  2. Mở `/settings`, bấm tab "Nội dung Bot Telegram".
  3. Xác minh 9 lệnh quản lý xuất hiện đầy đủ, `/nap` và `/sodu` không xuất hiện.
  4. Sửa mô tả `/orders`, xác minh thanh lưu nổi xuất hiện.
  5. Bấm "Lưu nội dung", cập nhật revision thành công.
  6. Chuyển sang tab "Tin nhắn & Câu chữ", mở modal Xem trước Telegram bubble minh họa.
  7. Kiểm tra layout responsive trên cả Desktop (1440px) và Mobile (390px, chuẩn Telegram in-app browser). Không phát sinh lỗi tràn ngang (`scrollWidth <= innerWidth`).
  8. Kiểm tra route trực tiếp `/settings/bot-content`.

---

## 5. Danh sách Artifacts & Screenshots

Các ảnh chụp màn hình kiểm thử thực tế đã được xuất tại:
- `.qa-artifacts/p12/admin-bot-content-desktop.png` (Desktop 1440x900)
- `.qa-artifacts/p12/admin-bot-content-mobile.png` (Mobile 390x844)
- Bản sao lưu trữ tại Artifact Directory: `C:\Users\Pho\.gemini\antigravity\brain\b52d9789-6bb2-4b86-9540-66f06f7c4b36\p12-qa\`

---

## 6. Danh sách Trạng thái Nghiệm thu (PASS / FAIL / NOT_RUN)

| STT | Nội dung nghiệm thu | Kết quả | Ghi chú |
|---|---|---|---|
| 1 | Tab & Trang "Nội dung Bot Telegram" trong Settings | **PASS** | Hoạt động trên `/settings`, `/settings?tab=bot-content` và `/settings/bot-content` |
| 2 | Danh sách 9 lệnh bot, tên chỉ đọc, sửa mô tả, không có /nap /sodu | **PASS** | Khớp chính xác `botCommandRegistry` |
| 3 | Phân loại 5 nhóm tin nhắn, đếm ký tự, validation plain-text | **PASS** | Chặn `<>`, `\n` trong lệnh, kiểm tra `{storeName}` |
| 4 | Xem trước tin nhắn Telegram minh họa | **PASS** | Modal dạng chat bubble, nhãn cảnh báo giả lập |
| 5 | Phân biệt rõ "Lưu nội dung" (DB) và "Đồng bộ menu Telegram" | **PASS** | UI và mô tả phân biệt hoàn toàn, hiển thị trạng thái `SYNCED`/`FAILED`/`UNKNOWN` |
| 6 | Xử lý xung đột phiên bản (HTTP 409) | **PASS** | Banner cảnh báo và nút tải lại dữ liệu mới |
| 7 | Giới hạn phân quyền chỉ OWNER được sửa | **PASS** | Tài khoản không phải OWNER chuyển sang chế độ chỉ đọc |
| 8 | Responsive 320px - 1440px, safe area cho Telegram browser | **PASS** | Không có horizontal scrollbar |
| 9 | Typecheck, Lint, Build Next.js | **PASS** | 0 warnings, 0 errors, build thành công |
| 10 | Browser E2E Playwright test tự động | **PASS** | Chạy thành công qua `tests/p12-browser.mjs` |
| 11 | Gửi tin nhắn và đồng bộ thực tế trên Telegram Bot LIVE | **NOT_RUN** | Cần môi trường production Telegram Bot token của chủ shop |

---

## 7. Blockers & Phối hợp Backend (Codex)
- **Không có blocker nào từ phía UI.** Backend API và contract của Codex đã cung cấp đầy đủ và chính xác tất cả các endpoint cần thiết.

