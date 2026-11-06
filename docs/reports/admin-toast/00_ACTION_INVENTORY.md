# Audit action Admin — trước triển khai

Ngày: 06/11/2026 (Asia/Saigon). Phạm vi: `apps/admin/src`, BFF và Admin SDK. Không có Sonner/Radix/shadcn toaster, React Query hoặc SWR trong dependencies. Feedback đang là state cục bộ và inline; không có global interceptor phát toast.

| Route/component | Action thật | Request/side effect | Feedback trước sửa | Cần bổ sung |
|---|---|---|---|---|
| `/login` | Đăng nhập | POST auth/login | Inline; mapping riêng, chưa xử lý malformed response rõ | Toast và inline tiếng Việt; khóa submit; giữ toast qua redirect |
| Header toàn Admin | Đăng xuất | POST auth/logout | Inline; throw LOGOUT_UNAVAILABLE | Chờ xác nhận, toast sống qua redirect, chống gửi lặp |
| Auth provider | Phiên hết hạn | 401 từ private GET/mutation | Redirect một lần | Toast hết phiên duy nhất, không spam polling |
| `/products` | Đồng bộ danh mục | POST catalog/sync-runs, GET polling | Banner cục bộ; timer; có thể mất feedback khi rời trang | Một loading toast rồi resolve; chỉ hoàn tất khi job SUCCEEDED |
| `/products` | Bật/tắt bán | PATCH catalog/products/:id | Banner cục bộ; optimistic version; lock theo sản phẩm | Success sau update; lỗi domain; không đảo toggle khi fail |
| ProductPriceDrawer | Lưu title/description/price/publish | PATCH catalog/products/:id | Banner page + inline drawer, có thể trùng | Một owner toast tại handler; validation cạnh trường |
| ProductPriceDrawer | Chọn giá gợi ý/reset/hủy | Chỉ state form | Inline/confirm | Không toast thành công lưu khi chưa submit hoặc cancel |
| `/settings` | Lưu bảo trì bán hàng | PATCH settings | Một dòng saveMessage chung cả success/fail | Một toast typed; pending lock; dùng DTO xác nhận |
| OrderDetailDrawer | Sao chép mã đơn | Clipboard | await + trạng thái inline | Toast success/fail, không copy success giả |
| PaymentDetailDrawer | Sao chép mã đơn/mã giao dịch | Clipboard | Không await/catch | Await và toast đúng kết quả |
| FulfillmentDetailDrawer | Sao chép mã đơn/mã supplier | Clipboard | Không await/catch | Await và toast đúng kết quả |
| CustomerDetailDrawer | Sao chép mã hồ sơ/mã đơn | Clipboard | Không await/catch | Await và toast đúng kết quả |
| `/`, `/dashboard` | Tải lại, CTA điều hướng | GET hoặc Link; dashboard alias redirect | Page error/skeleton | Không toast GET thành công; mapping lỗi inline an toàn |
| `/orders` | Search/filter/sort/page/detail | GET orders, GET orders/:id | Page/inline errors | Giữ error state; không thêm update/cancel/retry API không tồn tại |
| `/payments` | Tabs/filter/refetch/detail | GET payments/summary/health/reconciliation/:id | Page/inline errors | Không tạo/confirm thanh toán; dịch disabled reason/error |
| `/fulfillment` | Tabs/filter/refetch/detail | GET fulfillment/health/metrics/reconciliation/:id | Page/inline errors | Không có mutation retry/manual; không tạo nút giả |
| `/customers` | Filter/refetch/detail | GET customers/:id | Page/inline errors | Không có edit/block/unblock backend; không invent |
| `/wallet` | Làm mới snapshot ví | GET supplier/wallet | Page error; raw lastErrorCode có thể hiện | Không báo vừa sync supplier khi chỉ GET DB; dịch lỗi snapshot |
| Sidebar/header/help/dialog | Mở/đóng/navigation | State/router/Link | Không toast | Giữ không toast |

Hợp đồng thật: BFF/API trả `{data, requestId}` hoặc `{error:{code,reasonCodes?}, requestId}`; auth API có cả `error:string`. Admin SDK giữ code/status/requestId và reasonCodes đã allowlist. Mutation PATCH/POST không retry. BFF có kiểm tra session, Origin, CSRF, UUID, version. Backend có `PUBLISH_VALIDATION_FAILED`, `INVALID_QUERY`, `STALE_PRODUCT_VERSION`, `SYNC_ALREADY_RUNNING`, `SUPPLIER_CONFIG_OR_CONSENT_MISSING`, nhóm auth/session/settings và lỗi mạng/503.

Lỗi được xác nhận: default AdminApiError ghép code/status vào message; auth/provider có mapping trùng; Products copy error message trực tiếp; wallet và health có đường render code kỹ thuật. Cần chuẩn hóa tại client và tại các projection thông báo, không sửa backend business/auth/payment.
