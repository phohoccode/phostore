# P10 contract chốt cho Gemini / Codex

Ngày 2026-11-07. Gemini sở hữu UI customer; Codex sở hữu Bot, schema, access/session, route handlers và QA. Không đổi route/DTO dưới đây khi làm song song. Không chỉnh Admin Dashboard.

## Route cố định

- `/customer/orders/open#token=<43-char-base64url>`: landing đổi link. Fragment không gửi tới server. UI đọc fragment một lần, xóa bằng history.replaceState ngay, giữ token trong memory (không local/sessionStorage). Hiện nút “Mở đơn” để người dùng xác nhận POST; GET/previews không tiêu thụ link. Không hiển thị dữ liệu order trước POST.
- `/customer/orders/[publicCode]`: trang detail sau redemption. Không dùng AdminShell/RequireAdminAuth. Chỉ gọi endpoint session-bound bên dưới; tuyệt đối không gọi Admin API.
- `GET /api/customer/session`: trả `{data:{csrfToken:string}}`, đặt cookie pre-session chống CSRF nếu cần. Không trả order/credential. UI gọi trước POST. No-store.
- `POST /api/customer/redeem`: JSON `{token:string}`, header `x-customer-csrf` từ session endpoint. Kiểm tra Origin bằng origin cấu hình, browser cookie và CSRF. Thành công `{data:{publicCode:string,redirectPath:'/customer/orders/<publicCode>'}}`, cấp HttpOnly Secure SameSite=Strict cookie. UI dùng router.replace(redirectPath). Redirect chỉ path server tạo.
- `GET /api/customer/link-orders/[publicCode]`: `{data:CustomerOrderWebView}` với cookie session của link Telegram.
- `POST /api/customer/link-orders/[publicCode]/download`: body rỗng, header `x-customer-csrf`, cookie session của link Telegram. Trả application/zip + attachment filename hoặc JSON error. UI fetch blob, download qua object URL rồi revokeObjectURL; không cache/persist blob. Chỉ enabled nếu zipAvailable.

Cập nhật 2026-11-15: link Bot dùng `/api/customer/link-orders/*` để không bị session Customer Auth đang đăng nhập trên cùng browser ghi đè. `/api/customer/orders/*` là endpoint dashboard Customer Auth; route detail/download cũ giữ tương thích cho tab Bot chưa reload, nhưng mọi truy cập vẫn phải qua kiểm tra grant/ownership và CSRF đúng luồng. Xem [báo cáo sửa lỗi](P02_TELEGRAM_ORDER_LINK_FIX_2026-11-15.md).

Tất cả responses private dùng Cache-Control: no-store, Referrer-Policy: no-referrer, X-Content-Type-Options: nosniff. Customer page không analytics/third-party widgets. Không dùng token query parameter. Theo xác nhận của chủ shop, URL thanh toán hiện trỏ API nên thêm CUSTOMER_WEB_BASE_URL riêng cho frontend. Không fallback sang PAYMENT_RETURN_URL. Development mặc định http://localhost:3000 theo yêu cầu cập nhật; cookie customer_dev_session/customer_dev_csrf vẫn HttpOnly/SameSite=Strict nhưng không Secure trên HTTP local. Production bắt buộc frontend HTTPS công khai và dùng __Host-* Secure cookies. Link localhost chỉ kiểm thử trên máy chạy Next, không dùng cho khách mở bằng điện thoại.

## DTO

```ts
type CustomerOrderWebView = {
  publicCode: string; title: string; quantity: number;
  unitPriceVnd: number; totalVnd: number; createdAt: string;
  paymentState: string; purchaseState: string; fulfillmentState: string;
  status: 'PENDING_PAYMENT'|'PAID'|'PROCESSING'|'DELIVERED'|'EXPIRED'|'ATTENTION';
  statusLabel: string;
  expiresAt: string | null;
  description: string | null; usageGuide: string | null; warranty: string | null;
  deliveryFormat: 'P08'|'ZIP_V1'; zipAvailable: boolean;
  supportText: string;
};
```

Tiền VNĐ, thời gian ISO; UI format Asia/Ho_Chi_Minh. Metadata từ immutable delivery_metadata_snapshot. zipAvailable chỉ true khi PAID/PURCHASED/DELIVERED, refund NONE, ZIP_V1, encrypted fulfillment đúng owner, ZIP part SENT với ID và tất cả parts SENT. P08 false, không dựng ZIP giả. Không có supplier/credentials/owner ID trong DTO.

Backend là nguồn mapping duy nhất: pending → Chờ thanh toán; expired → Hết hạn thanh toán; PAID chưa mua → Đã thanh toán; đang xử lý → Đang xử lý; hoàn tất → Đã giao; reconciling/failure/uncertain → Cần hỗ trợ. PAID không đồng nghĩa DELIVERED. UI dùng statusLabel, có thể trình bày riêng ba raw states nhưng không suy diễn quyền Download.

## Error

Envelope `{error:{code:string}}`. Không echo token, order lookup result, SQL hoặc exception.

| Code | HTTP | UI |
|---|---|---|
| UNAUTHORIZED | 401 | Phiên hết hạn, quay lại Telegram lấy link mới |
| FORBIDDEN | 403 | Yêu cầu không hợp lệ, mở lại trang từ Telegram |
| NOT_FOUND | 404 | Không thể mở đơn này; dùng cùng lỗi cho không tồn tại/không có quyền |
| LINK_EXPIRED | 410 | Link hết hạn, đã dùng hoặc bị thu hồi; quay lại Telegram → Đơn hàng |
| NOT_DELIVERED | 409 | Chưa giao; không Download |
| DELIVERY_UNCERTAIN | 409 | Đang đối soát giao hàng; liên hệ hỗ trợ |
| ZIP_UNAVAILABLE | 409 | Tệp chưa khả dụng; liên hệ hỗ trợ |
| RATE_LIMITED | 429 | Thử lại sau ít phút |
| SERVICE_UNAVAILABLE | 503 | Tạm chưa tải được, thử lại; không retry redemption mù nếu mất ACK |

Link TTL 10 phút, one-time CSPRNG 32 bytes, DB chỉ hash. Session 30 phút, có grants từng order để nhiều tab hoạt động; mở link đơn khác cùng owner thêm grant, không mở rộng mọi đơn của owner. Link mới revoke link chưa dùng của cùng order. Cookie không cung cấp Telegram identity độc lập: link chuyển tiếp có thể bị người khác redeem trước. Không tuyên bố owner identity tuyệt đối; sau redeem, DB session/grants kiểm tra customer + owner snapshot cho mọi request.

## Phạm vi UI Gemini

Tạo hai page trên và customer components/CSS cần thiết. Codex cung cấp customer layout tách Admin provider và route handlers. Không sửa handlers, package customer access, migration hoặc Bot. Root layout integration do Codex xử lý. Giữ trang empty/error/loading, supportText, Download disabled đúng trạng thái; render text bằng React (không dangerouslySetInnerHTML). Không khởi chạy checkout/purchase/fulfillment từ UI.
