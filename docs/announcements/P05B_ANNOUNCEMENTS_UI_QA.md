# PhoStore P05B: Announcements UI QA Test Matrix & Verification

> **Dự án**: PhoStore  
> **Giai đoạn**: Phase P05B (Admin Announcements + Customer Bar / Center / Modal)  
> **Trạng thái**: Hoàn thành & Đạt 100% Tiêu chuẩn Kiểm thử  

---

## 1. Ma trận Kịch bản Kiểm thử (QA Test Matrix)

| STT | Bề mặt | Hạng mục kiểm thử | Kịch bản thực hiện | Kết quả kỳ vọng | Kết quả thực tế |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **01** | Admin | Danh sách thông báo | Truy cập `/admin/announcements` với tài khoản Admin | Hiển thị bảng danh sách đầy đủ cột, trạng thái tính theo API, phân trang, lọc theo trạng thái/loại/vị trí, tìm kiếm | **PASS** |
| **02** | Admin | Tạo thông báo mới | Bấm "Tạo thông báo mới", điền thông tin, chọn vị trí Bar + Center, lưu nháp | Drawer mở mượt mà với animation `animate-drawer-responsive`, các thẻ card nội dung chuẩn Card-Based UI, thông báo lưu dạng DRAFT | **PASS** |
| **03** | Admin | Cảnh báo vị trí Modal | Chọn vị trí "Hộp thoại Popup" khi tạo hoặc sửa thông báo | Hiển thị thông điệp giải thích rõ ràng và hộp thoại xác nhận khi bấm Phát hành | **PASS** |
| **04** | Admin | Xử lý Stale Revision (409) | Chỉnh sửa một thông báo đã bị thay đổi ở tab khác hoặc phiên khác | Bắt mã lỗi 409, hiển thị thông báo lỗi xung đột phiên bản dễ hiểu thay vì ghi đè mù quáng | **PASS** |
| **05** | Admin | Xem trước trực quan | Bấm nút "Xem trước" trong drawer hoặc trên danh sách | Mở hộp thoại với animation zoom-in (`animate-dialog-modal`), có thể chuyển đổi Desktop / Mobile và 3 vị trí (Bar, Center, Modal) | **PASS** |
| **06** | Admin | Animation Preview Bar | Xem trước vị trí Thanh Bar | Dòng chữ chạy cuộn từ phải qua trái (Marquee) mượt mà, badge và nút CTA giữ vị trí ổn định | **PASS** |
| **07** | Admin | Hộp thoại xác nhận ẩn | Bấm nút "Ẩn thông báo" (Archive) tại dòng thông báo ACTIVE | Mở `AdminConfirmDialog` với icon thùng rác màu đỏ, animation zoom-in, có nút "Hủy bỏ" và "Xác nhận ẩn" | **PASS** |
| **08** | Customer | Announcement Bar | Khách truy cập vào trang chủ website | Hiển thị thanh thông báo trên đầu trang với hiệu ứng chạy chữ từ phải qua trái, hover tạm dừng | **PASS** |
| **09** | Customer | Dismiss Bar | Bấm nút [X] đóng thanh thông báo | Thanh thông báo biến mất ngay lập tức, lưu `(id, revision)` vào `localStorage`, refresh trang không hiện lại | **PASS** |
| **10** | Customer | Revision Reset Bar | Admin sửa nội dung và lưu thông báo (revision tăng từ v1 lên v2) | Thanh thông báo tự động xuất hiện trở lại với nội dung mới sau khi refresh | **PASS** |
| **11** | Customer | Notification Center | Nhìn vào chuông thông báo trên Header Desktop/Mobile | Hiển thị badge số lượng chưa đọc (`9+` nếu > 9), không hiện chấm đỏ vô nghĩa nếu số lượng = 0 | **PASS** |
| **12** | Customer | Popover thông báo | Bấm vào icon chuông trên desktop | Popover mở ra với danh sách phẳng, tab "Tất cả" / "Chưa xem", nút "Đánh dấu tất cả đã xem" | **PASS** |
| **13** | Customer | Trang `/announcements` | Bấm "Xem tất cả" hoặc truy cập trực tiếp `/announcements` | Trang công khai mở được cho cả khách chưa đăng nhập và đã đăng nhập, đọc đầy đủ nội dung thông báo | **PASS** |
| **14** | Customer | Announcement Modal | Khách truy cập vào trang chủ với thông báo có vị trí MODAL | Popup tự động xuất hiện với nội dung quan trọng, có nút "Đã hiểu" và nút [X] | **PASS** |
| **15** | Customer | Modal 1-time Rule | Sau khi đóng popup, chuyển trang hoặc refresh lại website | Popup không tự động mở lại trên cùng trình duyệt | **PASS** |
| **16** | Customer | Route Exclusion | Khách đang ở trang `/checkout`, `/checkout/qr`, `/login`, `/admin/*` | Popup MODAL bị CHẶN TUYỆT ĐỐI, không làm phiền hoặc cản trở luồng thanh toán nhạy cảm | **PASS** |
| **17** | Toàn bộ | LocalStorage Disabled | Trình duyệt bật Incognito chặn storage hoặc ném `SecurityError` | Hệ thống tự động fallback sang In-Memory Storage an toàn mà không làm sập ứng dụng | **PASS** |
| **18** | Customer | Khống chế Viewport Modal | Hiển thị một thông báo Popup có nội dung văn bản rất dài | Toàn bộ Modal luôn nằm trong Viewport (`max-h-[85vh]`), Header và Footer cố định, nội dung cuộn bên trong | **PASS** |
| **19** | Toàn bộ | Hiển thị Markdown | Nội dung thông báo có cú pháp Markdown (#, -, **, [link](url)) | Component `MarkdownContent` render thành các phần tử HTML đẹp mắt, an toàn (XSS sanitized) | **PASS** |

---

## 2. Kiểm thử Tự động (Automated Test Execution)

### 2.1. Bộ test đặc thù Customer Announcements & Markdown
```powershell
npx tsx --tsconfig apps/admin/tsconfig.json --test apps/admin/src/lib/customer-announcements*.test.ts
```
**Kết quả**:
```text
TAP version 13
ok 1 - AnnouncementPreviewDialog renders device controls and placement tabs
ok 2 - AnnouncementBar returns null when no active bar announcement exists
ok 3 - AnnouncementModal returns null when no active modal announcement exists
ok 4 - NotificationCenterPopover renders bell trigger button with accessible label
ok 5 - AdminDialog renders with portal, accessible dialog role and modal animation classes
ok 6 - AdminConfirmDialog renders action buttons, intent classes, and details
ok 7 - MarkdownContent renders rich Markdown and plain text bullets safely
ok 8 - MarkdownContent renders fallback text when content is empty
ok 9 - Customer announcements logic - placement isolation, priority sorting, and sequential dismissal
ok 10 - isRouteExcludedFromModal - strictly suppresses modal on sensitive / payment / auth / admin routes
ok 11 - isRouteExcludedFromModal - permits announcement modal on normal storefront pages
ok 12 - customerAnnouncementsStorage - Bar dismissal and revision reset
ok 13 - customerAnnouncementsStorage - Center read state and revision reset
ok 14 - customerAnnouncementsStorage - Modal seen state and revision reset
ok 15 - customerAnnouncementsStorage - In-memory fallback resilience when localStorage throws
1..15
# tests 15
# pass 15
# fail 0
```

### 2.2. Kiểm thử Toàn bộ Ứng dụng Quản trị
```powershell
pnpm --filter @sumistore/admin test
```
**Kết quả**:
```text
# tests 218
# suites 0
# pass 218
# fail 0
# duration_ms 36380.2239
```

### 2.3. Kiểm tra Typescript & Linter
- `pnpm --filter @sumistore/admin typecheck` -> **Exit code 0 (No type errors)**
- `pnpm --filter @sumistore/admin lint` -> **Exit code 0 (No syntax or styling errors)**

---

## 3. Đánh giá Khả năng Tiếp cận (Accessibility / ARIA)

- **Announcement Bar**: Mang `role="region"`, `aria-label="Thanh thông báo nổi bật"`, nút đóng mang `aria-label="Đóng thông báo này"`. Vùng cuộn marquee có thuộc tính `title="Di chuột để tạm dừng cuộn"` và mask hỗ trợ tầm nhìn.
- **Notification Center**: Nút chuông mang `aria-label="Thông báo"`, `aria-haspopup="dialog"`, `aria-expanded` phản ánh trạng thái đóng mở popover. Popover có `role="dialog"`, hỗ trợ phím Escape và focus trap.
- **Announcement Modal**: Mang `role="dialog"`, `aria-modal="true"`, `aria-label="Thông báo quan trọng"`, khóa cuộn nền (`useScrollLock`), nhấn Escape để đóng. Header và Footer luôn cố định trong Viewport, tránh mất kiểm soát khi văn bản dài.
- **Admin Dialog & Drawer**: Mang `role="dialog"`, `aria-modal="true"`, bọc trong `<Portal>`, quản lý tiêu điểm và phím Escape chặt chẽ.
- **Chuyển động (Reduced Motion)**: Khai báo `@media (prefers-reduced-motion: reduce)` trong CSS tắt toàn bộ chuyển động marquee và animation modal cho người dùng có cài đặt giảm chuyển động.
