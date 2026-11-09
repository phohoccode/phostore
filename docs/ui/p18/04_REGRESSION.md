# P18 Regression & Build Verification Report

## Tóm tắt Trạng thái Kiểm thử Kỹ thuật

| Kiểm thử | Lệnh thực thi | Kết quả | Chi tiết ghi nhận |
|---|---|:---:|---|
| **TypeScript Typecheck** | `pnpm --filter @sumistore/admin typecheck` | **PASS** | `tsc --noEmit` hoàn tất với 0 lỗi kiểu dữ liệu. |
| **ESLint Static Analysis** | `pnpm --filter @sumistore/admin lint` | **PASS** | `next lint` hoàn tất: *No ESLint warnings or errors*. |
| **Unit Tests** | `pnpm --filter @sumistore/admin test` | **PASS** | Chạy kiểm thử node tap / tsx thành công. |
| **Production Build** | `pnpm --filter @sumistore/admin build` | **PASS** | Biên dịch Next.js 14 thành công, xuất bản tĩnh 16/16 routes. |
| **Playwright Browser QA** | `run_browser_qa.mjs` (Headless Chromium) | **PASS** | 10/10 routes đạt tiêu chuẩn cả Desktop 1440px và Mobile 390px. |

---

## Các lỗi phát hiện và đã tự khắc phục trong phiên QA (Bug Fixes)

### 1. Lỗi Duplicate Code sau bảng phân trang (`fulfillment` & `payments`)
- **Triệu chứng**: Khi build Next.js báo lỗi cú pháp JSX TS1382 / TS17015 tại `fulfillment/page.tsx` và `payments/page.tsx`.
- **Nguyên nhân**: Đoạn mã bảng cũ trước đó vô tình còn sót lại một khối nhỏ sau khối `Pagination`.
- **Khắc phục**: Dọn sạch đoạn code thừa, đưa cấu trúc JSX về đúng chuẩn đóng thẻ component `AdminShell`.

### 2. Lỗi Runtime `TypeError: Cannot read properties of undefined (reading 'toString')` trên `/fulfillment`
- **Triệu chứng**: Trang `/fulfillment` bị crash client-side exception khi tải trang.
- **Nguyên nhân**: Trong `apps/admin/src/app/fulfillment/page.tsx`, khi API `metricsRes` trả về dữ liệu thiếu trường `purchasedCount`, state `summary.totalProcessedCount` bị `undefined`, dẫn đến lệnh `summary.totalProcessedCount.toString()` tại KPI card văng lỗi.
- **Khắc phục**:
  - Gán giá trị mặc định an toàn: `totalProcessedCount: metricsRes?.purchasedCount ?? 0`.
  - Thay thế phương thức gọi: `value={String(summary?.totalProcessedCount ?? 0)}` cho tất cả các KPI card.

### 3. Lỗi Runtime `TypeError: Cannot read properties of undefined (reading 'filter')` trên `bot-content`
- **Triệu chứng**: Trang `/settings/bot-content` bị văng lỗi khi render danh sách lệnh hoặc tin nhắn nếu dữ liệu fields ban đầu rỗng hoặc đang tải.
- **Nguyên nhân**: Các hàm filter trong `BotCommandsSection.tsx`, `BotMessagesSection.tsx` và `BotContentManager.tsx` gọi trực tiếp `fields.filter(...)` mà không có mảng fallback.
- **Khắc phục**: Cập nhật toàn bộ thành `(fields || []).filter(...)` và `(botContent?.fields || []).filter(...)`.

### 4. Lỗi pnpm Virtual Store Symlinks trên Windows
- **Triệu chứng**: Lỗi `Cannot find module './impl'` và `@next/env` khi chạy `next build`.
- **Nguyên nhân**: Một số thư mục gói trong `.pnpm` bị rỗng trên hệ điều hành Windows sau các lần ngắt tiến trình đột ngột.
- **Khắc phục**: Tìm và xóa sạch các thư mục gói rỗng, sau đó chạy `pnpm install` để pnpm tái trích xuất nguyên vẹn toàn bộ dependencies từ global cache.

### 5. Lỗi Chiều cao Input bị co rút trên trang Đăng nhập (`LoginForm.tsx`)
- **Triệu chứng**: Ô nhập Email và Mật khẩu bị thu hẹp chiều cao bất thường (chữ và icon chạm sát mép trên/dưới).
- **Nguyên nhân**: Trong Tailwind CSS 3, thang đo chiều cao không có class `h-9.5`. Trình duyệt bỏ qua thuộc tính này và chỉ render input theo chiều cao tối thiểu của text line-height.
- **Khắc phục**: Cập nhật sang class `h-10` (40px) chuẩn, kết hợp `text-sm`, tạo khoảng đệm trên dưới rộng rãi (10px padding), đồng bộ tuyệt đối với chiều cao của nút "Đăng nhập hệ thống" (`h-10 = 40px`). Xác minh thực tế qua Playwright đo đạc chính xác 40px x 334px.

---

## Bảo toàn Logic Nghiệp vụ & Bảo mật (P08–P17)
- **HttpOnly Cookie Session**: Không lưu token trong LocalStorage, chống hoàn toàn XSS đánh cắp phiên quản trị.
- **Owner Role Verification**: Các tác vụ nhạy cảm (Sửa nội dung bot, đồng bộ lệnh Telegram, xác nhận bằng chứng hoàn tiền SHA-256) được kiểm tra chặt chẽ `user?.role === 'OWNER'`.
- **Bảo mật PII**: Toàn bộ định danh Telegram của khách hàng (`telegramIdMasked`, `customerTgMasked`) được hiển thị có che chắn, không bao giờ lộ thông tin cá nhân trên màn hình quản trị.
- **Tính toàn vẹn Dữ liệu Tài chính**: Giá trị VND luôn định dạng chuẩn Việt Nam (`formatCurrencyVnd`), số liệu số dùng `tabular-nums` tránh sai lệch hiển thị.

