# Admin toast — triển khai và mapping

Ngày kiểm tra: 06/11/2026 (Asia/Saigon).

## Đã triển khai

- `AdminNotificationsProvider` và `AdminToaster` được mount tại root layout, bên ngoài `AdminAuthProvider`. Toast có giới hạn bốn mục, dedupe theo thao tác, pending → terminal cùng ID, tự đóng, nút đóng, `aria-live` polite/assertive, z-index cao hơn drawer và responsive.
- `NotificationStore` là store thuần, bounded và testable. Không dùng global fetch interceptor để tránh duplicate owner. Mutation handler chịu trách nhiệm phát thông báo sau khi response và state màn hình đã cập nhật.
- `admin-feedback.ts` chuẩn hóa response `{error:{code,message,details,reasonCodes},requestId}`, `{code,message}`, lỗi HTTP, mạng, timeout, malformed response. `AdminApiError` giữ `code`, `sourceCode`, `statusCode`, `reasonCodes`, `requestId`; UI chỉ dùng mapping allowlist tiếng Việt.
- `LiveAdminDataProvider` coi `json.error` kể cả HTTP 2xx là lỗi, reject response malformed, không ghép status/code/raw message vào UI. Không thêm retry.
- Login/logout/session-expiry, Products save/publish/sync, Settings save và clipboard dùng API chung. Logout/session toast ở provider ngoài auth nên không mất khi redirect.
- Clipboard ở Order/Payment/Fulfillment/Customer await `navigator.clipboard.writeText`, chống click đồng thời và chỉ báo success sau khi Promise hoàn tất.
- Wallet/error projections và timeline đã không còn render raw `lastErrorCode`, `reasonCode` hoặc event kind; dùng text tiếng Việt xác nhận được. Field validation của Product drawer vẫn cạnh trường.

## Mapping chính

| Mã/điều kiện | UI |
|---|---|
| `PUBLISH_VALIDATION_FAILED` + reason allowlist | Chưa thể bật bán sản phẩm, kèm lý do giá/tồn kho đã xác minh |
| `INVALID_QUERY`, HTTP 400 | Không thể tải kết quả theo bộ lọc; kiểm tra điều kiện lọc |
| 401 / `ADMIN_AUTH_REQUIRED` | Phiên đăng nhập đã hết hạn; redirect một lần |
| 403 | Không có quyền; liên hệ quản trị viên nếu cần |
| 409 / stale / sync running | Dữ liệu hoặc tiến trình đã thay đổi; tải lại/trạng thái hiện tại |
| 422 | Thông tin chưa hợp lệ; field error vẫn ở form |
| 429 | Thao tác quá nhanh |
| 5xx/backend | Hệ thống gặp sự cố; kiểm tra trạng thái rồi thử lại |
| network/timeout | Kết quả có thể chưa chắc chắn; kiểm tra trạng thái trước khi thử lại |
| unknown | Thao tác chưa hoàn tất |

`requestId`, mã kỹ thuật và exception chỉ nằm trong structured error/debug evidence; không xuất hiện trong toast, banner hoặc inline UI thông thường.
