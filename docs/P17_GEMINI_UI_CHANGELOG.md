# P17 Admin UI Changelog: Trạng Thái Đơn & Yêu Cầu Hoàn Tiền

## 1. Tóm tắt thay đổi
Triển khai lần đầu giao diện xử lý đơn hàng và yêu cầu hoàn tiền (P17 V2) trên ứng dụng Admin (`apps/admin`), kết nối trực tiếp với backend Fastify và BFF authenticated của Codex.

---

## 2. Danh sách file thay đổi & tạo mới

### 2.1. File tạo mới
1. **`apps/admin/src/components/OrderResolutionsTable.tsx`**:
   - Component hiển thị bảng danh sách đơn cần xử lý.
   - Hỗ trợ hiển thị trên Desktop (bảng chuẩn 6 cột) và Mobile (dạng thẻ xếp chồng không bị tràn ngang).
   - Render mã đơn, phiên bản revision, số tiền đã thanh toán, thời điểm cập nhật, badge trạng thái và nút "Xử lý".
   - Tích hợp trạng thái Loading Skeleton và Empty State ("Không có đơn cần xử lý").
2. **`apps/admin/src/components/OrderResolutionDrawer.tsx`**:
   - Drawer chuyên dụng cho việc đối soát đơn hàng và xử lý yêu cầu hoàn tiền.
   - Header hiển thị mã đơn, nút sao chép, badge trạng thái, số tiền và thời gian.
   - 3 khối trạng thái độc lập: Thanh toán (`paymentState` + `capturedAmountVnd`), Mua nguồn (`purchaseState` + redacted attempt count), Giao hàng (`fulfillmentState`).
   - Thẻ thông tin yêu cầu hoàn tiền (khi có `refundRequest`).
   - Form ghi nhận chứng từ hoàn tiền (`PENDING_CONFIRMATION`) với các trường: mã tham chiếu và mã băm SHA-256 hex (64 ký tự).
   - Lịch sử thao tác (`timeline`) từ server.
   - Các hành động dựa trên `can*`: Tiếp nhận xem xét (`REVIEW`), Từ chối hoàn (`REJECTED`), Ghi nhận chứng từ (`PENDING_CONFIRMATION`), Xác minh hoàn tiền (`REFUNDED`), Thử giao lại (`retryDelivery`).
   - Kiểm soát quyền Chủ sở hữu (`isOwner`), xử lý xung đột 409 bằng cách refresh tự động.
3. **`apps/admin/__tests__/p17-resolution-ui.test.ts`**:
   - Bộ 9 test case đơn vị kiểm tra:
     - Render đúng nhãn tiếng Việt cho tất cả trạng thái của `ResolutionStatusBadge`, `OverdueBadge`, `RefundStatusBadge`.
     - Tuyệt đối không xuất hiện các chuỗi bị cấm như "Chờ có hàng", "Hết hàng", "Mua lại".
     - Render `OrderResolutionsTable` với dữ liệu rỗng và dữ liệu đầy đủ, kiểm tra không lộ secret/Telegram ID trong DOM.
     - Kiểm tra ánh xạ mã lỗi thân thiện (`friendlyError`) và thông báo thành công (`actionSuccess`).
     - Kiểm tra `LiveAdminDataProvider` gửi đúng query params và mutation payload kèm CSRF token.
4. **`apps/admin/__tests__/p17-browser.mjs`**:
   - Kiểm thử tự động trên trình duyệt thật (Playwright) kết nối với PostgreSQL cô lập và stack backend thật.
   - Kiểm tra đăng nhập với phiên thật, điều hướng `/orders?tab=resolutions` ở cả Desktop (1440px) và Mobile (390px).
   - Kiểm tra không bị tràn thanh cuộn ngang (`scrollWidth <= innerWidth + 1`).
   - Mở Drawer, kiểm tra 3 khối trạng thái độc lập, chụp screenshot lưu trữ artifact.
5. **`docs/P17_GEMINI_UI_AUDIT.md`**:
   - Báo cáo audit kiến trúc UI, luồng gọi API, thiết kế thành phần và khuyến nghị cho Codex.
6. **`docs/P17_GEMINI_UI_CHANGELOG.md`**:
   - Tài liệu chi tiết các thay đổi trong phiên làm việc này.
7. **`docs/P17_GEMINI_UI_QA.md`**:
   - Báo cáo QA ma trận kiểm thử, bằng chứng thực tế Network và screenshot.

### 2.2. File chỉnh sửa
1. **`apps/admin/src/lib/admin-data-provider.ts`**:
   - Thêm import `AdminOrderResolutionDto` từ `@sumistore/contracts`.
   - Bổ sung 3 method vào `AdminDataProvider` và `LiveAdminDataProvider`:
     - `getOrderResolutions(query, options)`
     - `getOrderResolution(id, options)`
     - `updateOrderResolution(id, action, input, options)`
2. **`apps/admin/src/lib/admin-feedback.ts`**:
   - Mở rộng `AdminActionKey` với các action mới: `resolutionReview`, `resolutionPendingConfirmation`, `resolutionRefunded`, `resolutionRejected`.
   - Bổ sung ánh xạ thông báo thành công trong `actionSuccess`.
   - Bổ sung ánh xạ thông báo lỗi tiếng Việt thân thiện trong `friendlyError` cho các mã lỗi P17: `REFUND_NOT_VERIFIED`, `REFUND_VERIFICATION_FAILED`, `REVISION_CONFLICT`, `REFUND_TRANSITION_CONFLICT`, `REFUND_EVIDENCE_REQUIRED`, `EVIDENCE_PAIR_REQUIRED`, `REFUND_NOT_ELIGIBLE`, `REFUND_OUTCOME_UNCERTAIN`, `REFUND_DELIVERY_CONFLICT`, `PAYMENT_CAPTURE_NOT_VERIFIED`.
3. **`apps/admin/src/components/StatusBadge.tsx`**:
   - Xuất khẩu component `ResolutionStatusBadge` hiển thị trạng thái chuẩn theo hợp đồng P17.
   - Xuất khẩu component `OverdueBadge` hiển thị cảnh báo quá hạn 24 giờ.
   - Xuất khẩu component `RefundStatusBadge` hiển thị trạng thái yêu cầu hoàn tiền.
4. **`apps/admin/src/components/OrderDetailDrawer.tsx`**:
   - Thêm prop `onOpenResolution?: (orderId: string) => void`.
   - Bổ sung nút "Xử lý & Hoàn tiền" khi đơn hàng ở trạng thái cần chú ý hoặc đang đối soát.
5. **`apps/admin/src/app/orders/page.tsx`**:
   - Tích hợp thanh chuyển Tab giữa "Tất cả đơn hàng" và "Đơn cần xử lý & Hoàn tiền".
   - Hỗ trợ tham số URL `tab=resolutions` để liên kết trực tiếp.
   - Quản lý state, bộ lọc trạng thái xử lý, cờ quá hạn 24h, phân trang và drawer cho hàng đợi xử lý.
6. **`.gitignore`**:
   - Bổ sung `.agent-sync/` vào danh sách bỏ qua của git.

