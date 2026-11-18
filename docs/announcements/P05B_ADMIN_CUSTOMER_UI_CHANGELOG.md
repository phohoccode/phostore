# PhoStore P05B: Admin Announcements + Customer Placements Changelog

> **Giai đoạn**: PhoStore Phase P05B  
> **Phạm vi**: Giao diện Quản trị `/admin/announcements` + 3 Vị trí Khách hàng (`AnnouncementBar`, `NotificationCenterPopover` / `/announcements`, `AnnouncementModal`)  
> **Tham chiếu hợp đồng**: [`docs/announcements/P05A_ANNOUNCEMENTS_API_CONTRACT.md`](./P05A_ANNOUNCEMENTS_API_CONTRACT.md)  
> **Tài liệu Audit UX**: [`docs/announcements/P05B_UI_AUDIT.md`](./P05B_UI_AUDIT.md)

---

## 1. Tổng quan thay đổi

P05B hoàn thành việc kết nối 100% API V1 thật từ P05A vào cả 2 bề mặt:
1. **Admin Workspace** (`/admin/announcements`): Card-Based UI nhất quán, Drawer đồng bộ theo cấu trúc chuẩn `CustomerDetailDrawer`, Dialog xem trước và Dialog xác nhận có animation mượt mà (`animate-dialog-modal` + `animate-dialog-backdrop`).
2. **Customer Website**: Strict Flat UI / Open Layout, bao gồm:
   - **Thanh thông báo (Bar)**: Cuộn chữ mượt mà từ phải sang trái (Marquee), tạm dừng khi hover, không bị cắt ngắn nội dung, ghi nhớ đóng theo `(id, revision)`.
   - **Trung tâm thông báo (Center)**: Chuông header desktop & mobile, popover gọn gàng, trang công khai `/announcements` cho khách vãng lai và đăng nhập, tính unread badge giới hạn `9+`, lưu trạng thái đã xem client-side.
   - **Hộp thoại khẩn cấp (Modal)**: Popup quan trọng hiển thị 1 lần duy nhất cho mỗi `(id, revision)`, loại trừ hoàn toàn trên các luồng nhạy cảm (`/checkout`, `/checkout/qr`, `/admin/*`, `/login`, v.v.). **Luôn nằm trong viewport người dùng** (`max-h-[85vh]` kèm thân cuộn độc lập `flex-1 overflow-y-auto min-h-0`, header và footer luôn cố định), hỗ trợ hiển thị Markdown đầy đủ.

---

## 2. Chi tiết các tệp được tạo mới và cập nhật

### 2.1. Admin Surface (`apps/admin`)
- [`apps/admin/src/app/admin/(protected)/announcements/page.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/announcements/page.tsx):
  - Trang danh sách thông báo quản trị: thanh công cụ tìm kiếm debounce, bộ lọc đa chiều (trạng thái, phân loại, vị trí hiển thị), phân trang `TablePagination`, trạng thái rỗng/đang tải/lỗi.
  - Tích hợp trực tiếp các hành động: Xem trước, Sửa (mở drawer), Phát hành ngay, Ẩn thông báo.
  - Sử dụng `AdminConfirmDialog` cho hộp thoại xác nhận ẩn thông báo với animation zoom-in mượt mà.
- [`apps/admin/src/components/announcements/announcement-form-drawer.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/announcements/announcement-form-drawer.tsx):
  - Đồng bộ hoàn toàn theo cấu trúc chuẩn của `CustomerDetailDrawer.tsx`: bọc trong `<Portal>`, hiệu ứng trượt `animate-drawer-responsive`, phân chia rõ ràng các khối thẻ card (`Nội dung`, `Phân loại & Vị trí`, `Nút hành động CTA`, `Lịch trình`).
  - Hỗ trợ và hướng dẫn nhập Markdown cho trường nội dung chi tiết.
  - Xử lý chuyển đổi timezone địa phương sang UTC ISO string trước khi gửi lên API V1.
  - Validation chi tiết inline (tiêu đề max 160 ký tự, nội dung max 10.000 ký tự, URL hợp lệ, thời gian kết thúc > bắt đầu).
  - Bắt lỗi xung đột phiên bản `409 ANNOUNCEMENT_CONFLICT` với thông báo rõ ràng cho Admin.
  - Sử dụng `AdminConfirmDialog` để cảnh báo khi bật vị trí `MODAL` (popup hiển thị đến toàn bộ khách hàng chưa xem).
- [`apps/admin/src/components/AdminDialog.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/AdminDialog.tsx):
  - Thành phần hộp thoại dùng chung cho toàn bộ Admin:
    - Bọc trong `<Portal>` tại `document.body` tránh lỗi stacking context.
    - Hiệu ứng backdrop fade-in (`animate-dialog-backdrop`) và modal zoom/scale in (`animate-dialog-modal`).
    - Hỗ trợ khóa cuộn trang (`useScrollLock`) và phím tắt Escape.
    - Xuất khẩu sẵn `AdminDialog` và `AdminConfirmDialog` (hỗ trợ các intent: `danger`, `brand`, `warning`, `info`).
- [`apps/admin/src/components/announcements/announcement-preview-dialog.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/announcements/announcement-preview-dialog.tsx):
  - Hộp thoại xem trước trực quan với animation `animate-dialog-modal`.
  - Bộ chuyển đổi thiết bị Desktop (khung trình duyệt) / Mobile (khung điện thoại 375px).
  - 3 tab vị trí xem trước: Tab 1 (Bar) mô phỏng cuộn chữ Marquee chân thực như website khách hàng, Tab 2 (Center popover), Tab 3 (Modal dialog hỗ trợ Markdown và scroll nội bộ).
- [`apps/admin/src/components/AdminSidebar.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/AdminSidebar.tsx):
  - Bổ sung mục điều hướng "Thông báo" (`/admin/announcements`) với biểu tượng `Megaphone`.

### 2.2. Universal Markdown Component
- [`apps/admin/src/components/MarkdownContent.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/MarkdownContent.tsx):
  - Thành phần hiển thị Markdown dùng chung cho toàn bộ dự án (Mô tả sản phẩm, Thông báo Popup Modal, Trang trung tâm thông báo `/announcements`, Hướng dẫn & Bảo hành đơn hàng):
    - Tích hợp `react-markdown`, `remark-gfm` và `rehype-sanitize`.
    - Bộ component chuẩn PhoStore Flat UI (tiêu đề h1-h4, danh sách ul/ol/li, bảng cuộn ngang responsive, khối code, blockquote, liên kết an toàn).
    - Tự động chuẩn hóa gạch đầu dòng (`•`), emoji và ngắt dòng an toàn mà không làm hỏng cú pháp CommonMark chuẩn.
- [`apps/admin/src/components/storefront/product-description.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/storefront/product-description.tsx):
  - Tái cấu trúc để kế thừa trực tiếp từ `MarkdownContent`, đảm bảo thống nhất một nguồn chân lý (Single Source of Truth) và tương thích ngược 100%.

### 2.3. Customer Placements & Shared Context
- [`apps/admin/src/components/announcements/announcement-bar.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/announcements/announcement-bar.tsx):
  - Thanh thông báo trên đầu trang:
    - Badge cố định bên trái theo phân loại (Thông tin / Ưu đãi / Bảo trì / Quan trọng).
    - Vùng giữa chạy chữ liên tục từ phải sang trái (`animate-marquee-bar`), có mask làm mờ 2 đầu và tạm dừng khi hover chuột.
    - Nút CTA và nút đóng [X] cố định bên phải.
    - Nhớ trạng thái đóng theo `(id, revision)` vào `localStorage`.
- [`apps/admin/src/components/announcements/notification-center-popover.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/announcements/notification-center-popover.tsx):
  - Nút chuông tích hợp trên Customer Header: hiển thị badge số lượng chưa đọc (giới hạn `9+`).
  - Popover desktop: lọc "Tất cả" / "Chưa xem", nút "Đánh dấu tất cả đã xem", liên kết "Xem tất cả" tới `/announcements`.
- [`apps/admin/src/components/announcements/announcement-modal.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/announcements/announcement-modal.tsx):
  - Hộp thoại thông báo quan trọng tự động xuất hiện tối đa 1 lần cho mỗi `(id, revision)`.
  - **Khống chế Viewport Tuyệt đối**: Card modal có `max-h-[85vh] sm:max-h-[88vh] flex flex-col`.
  - **Header cố định (`shrink-0`)**: Luôn thấy phân loại và nút đóng [X].
  - **Thân cuộn độc lập (`flex-1 overflow-y-auto overscroll-contain min-h-0`)**: Tích hợp `MarkdownContent` hiển thị văn bản định dạng đẹp mắt, nội dung dài cuộn bên trong mà không làm tràn khỏi màn hình.
  - **Footer cố định (`shrink-0`)**: Nút "Đã hiểu" và CTA luôn nằm trong tầm mắt người dùng.
  - Kiểm tra điều kiện loại trừ route: bị chặn hoàn toàn trên `/checkout*`, `/login*`, `/admin*`, `/account/orders*`.
- [`apps/admin/src/app/announcements/page.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/announcements/page.tsx):
  - Trang trung tâm thông báo toàn màn hình công khai cho khách hàng, hỗ trợ đọc toàn văn nội dung Markdown và quản lý lịch sử thông báo đã xem.
- [`apps/admin/src/lib/customer-announcements-context.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/customer-announcements-context.tsx):
  - Context Provider cung cấp dữ liệu thông báo cho toàn bộ Customer surface:
    - Tự động revalidate khi tab chuyển sang foreground / focus.
    - Chu kỳ polling nhẹ nhàng mỗi 90 giây khi tab đang hiển thị.
    - Sử dụng `AbortController` chống tràn request và race conditions.
    - Phân tách danh sách theo placement (`BAR`, `CENTER`, `MODAL`) và sắp xếp ưu tiên theo `priority DESC`, `startsAt DESC`.
- [`apps/admin/src/lib/customer-announcements-storage.ts`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/customer-announcements-storage.ts):
  - Cơ chế lưu trữ an toàn `localStorage` với tiền tố `phostore_announcements_*`.
  - Tự động chuyển đổi sang bộ nhớ trong (In-Memory fallback) nếu `localStorage` bị chặn hoặc xảy ra lỗi `SecurityError`/`QuotaExceeded`.
  - Tự động reset trạng thái khi `revision` của thông báo thay đổi trên server.
- [`apps/admin/src/components/customer-header.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/customer-auth/customer-header.tsx):
  - Gắn `AnnouncementBar` lên đầu header, chuông thông báo `NotificationCenterPopover` trên desktop navbar và nút chuông mobile kèm liên kết ngăn kéo điều hướng.
- [`apps/admin/src/components/RouteProviders.tsx`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/RouteProviders.tsx):
  - Bọc `CustomerAnnouncementsProvider` và `AnnouncementModal` cho tất cả các route non-admin.
- [`apps/admin/src/app/globals.css`](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/globals.css):
  - Bổ sung `@keyframes marqueeHorizontal` và class `.animate-marquee-bar`.
  - Tích hợp `@keyframes dialogBackdropFadeIn` (`.animate-dialog-backdrop`) và `@keyframes dialogModalZoomIn` (`.animate-dialog-modal`).
  - Hỗ trợ `prefers-reduced-motion` tự động ngắt hoạt ảnh cho người dùng nhạy cảm với chuyển động.

---

## 3. Kết quả kiểm thử & Xác thực

- **Unit & Logic Tests**:
  - `src/lib/customer-announcements-storage.test.ts`: Pass 4/4
  - `src/lib/customer-announcements-route-exclusion.test.ts`: Pass 2/2
  - `src/lib/customer-announcements-context.test.ts`: Pass 1/1
  - `src/lib/customer-announcements-components.test.ts`: Pass 8/8 (bao gồm kiểm thử MarkdownContent, Viewport bounds, Dialog animation)
  - `src/lib/product-description.test.ts`: Pass 12/12
  - **Tổng cộng**: 27/27 tests đặc thù Announcements & Markdown đều PASS 100%.
- **Toàn bộ Test Suite `@sumistore/admin`**: 218/218 tests PASS 100%.
- **Typecheck & Linter**: 0 errors (`pnpm --filter @sumistore/admin typecheck` & `pnpm --filter @sumistore/admin lint`).
