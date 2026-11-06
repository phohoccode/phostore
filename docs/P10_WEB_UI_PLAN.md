# P10 Web UI Plan — Customer Order Detail & Redemption Flow

Ngày lập: 2026-11-07  
Người thực hiện: Gemini (Senior Next.js Frontend & Full-Stack UI/UX Engineer)  
Dựa trên hợp đồng: `docs/P10_CUSTOMER_ORDER_WEB_CONTRACT.md` (Codex)

---

## 1. Mục tiêu & Phạm vi
- Xây dựng giao diện web dành riêng cho **KHÁCH HÀNG** khi bấm "Mở đơn" từ Telegram Bot SumiStore.
- Tối ưu hóa trải nghiệm trên Telegram In-App Browser (mobile 360px - 430px) và trình duyệt desktop/mobile thông thường.
- Không đụng chạm Admin Dashboard, không dùng chung `AdminShell` / `RequireAdminAuth`.
- Tuyệt đối không dẫn khách sang đối tác cung cấp (SumiStore Partner) hoặc làm lộ nguồn hàng.
- Không hiển thị plaintext credentials; chỉ hỗ trợ tải file ZIP an toàn (`zipAvailable === true`) qua endpoint authenticated của Codex.

---

## 2. Luồng hoạt động (User Flow)

```
[Telegram Bot "Mở đơn"]
        │
        ▼ URL: /customer/orders/open#token=<base64url>
┌────────────────────────────────────────────────────────┐
│ 1. Trang Xác nhận Mở đơn (/customer/orders/open)       │
│ - Đọc fragment #token một lần bằng window.location.hash│
│ - Xóa fragment ngay bằng history.replaceState()         │
│ - Giữ token trong React state/memory (không storage)   │
│ - Lấy CSRF token từ GET /api/customer/session          │
│ - Người dùng bấm "Mở đơn hàng" (tránh bot prefetch)    │
│ - POST /api/customer/redeem kèm x-customer-csrf        │
│ - Nhận HttpOnly cookie & redirectPath                  │
│ - router.replace(redirectPath)                         │
└───────────────────────┬────────────────────────────────┘
                        │
                        ▼ URL: /customer/orders/[publicCode]
┌────────────────────────────────────────────────────────┐
│ 2. Trang Chi tiết Đơn hàng (/customer/orders/[code])   │
│ - GET /api/customer/orders/[publicCode] với session     │
│ - Hiển thị: Mã đơn, thời gian (Asia/Ho_Chi_Minh),      │
│   tiến trình 3 bước, tóm tắt sản phẩm, giá tiền VNĐ    │
│ - Mô tả / Hướng dẫn / Bảo hành từ snapshot             │
│ - Nếu DELIVERED & zipAvailable: Khối Tải file ZIP       │
│ - Nếu PROCESSING/PAID: Thông báo đang xử lý đơn hàng   │
│ - Nếu ATTENTION: Thông báo hỗ trợ & nút liên hệ        │
│ - Quản lý download blob -> object URL -> revoke memory │
└────────────────────────────────────────────────────────┘
```

---

## 3. Kiến trúc Component & Thư mục

```
apps/admin/src/
├── app/
│   └── customer/
│       ├── layout.tsx                     (Đã có: bypass AdminAuthProvider, force-dynamic)
│       └── orders/
│           ├── open/
│           │   └── page.tsx               (Trang landing xác nhận mở đơn từ Telegram token)
│           └── [publicCode]/
│               ├── page.tsx               (Trang chi tiết đơn hàng cho khách)
│               └── loading.tsx            (Skeleton loading đồng nhất)
├── components/customer/
│   ├── CustomerHeader.tsx                 (Thanh header: logo SumiStore, nút Về Telegram)
│   ├── OrderStatusBanner.tsx              (Banner trạng thái, tiến trình 3 bước)
│   ├── OrderSummaryCard.tsx               (Tên sản phẩm, số lượng, tổng tiền VNĐ)
│   ├── ProductInfoAccordion.tsx           (Mô tả, Hướng dẫn sử dụng, Chính sách bảo hành)
│   ├── DeliveryZipCard.tsx                (Khu vực tải file ZIP an toàn khi DELIVERED)
│   ├── CustomerErrorState.tsx             (Các trạng thái lỗi 401, 403, 404, 410, 429, 503)
│   └── CustomerOrderSkeleton.tsx          (Khung xương loading khớp layout)
└── lib/customer/
    ├── formatters.ts                      (Format tiền VND, ngày giờ ICT, status mapping)
    └── client.ts                          (API client gọi session, redeem, detail, download)
```

---

## 4. Xử lý Trạng thái & Mã lỗi (Error Mapping)

Theo chuẩn hợp đồng `docs/P10_CUSTOMER_ORDER_WEB_CONTRACT.md`:
- `UNAUTHORIZED` (401): Phiên truy cập hết hạn. Hướng dẫn quay lại Telegram lấy link mới.
- `FORBIDDEN` (403): Yêu cầu không hợp lệ hoặc sai nguồn gốc.
- `NOT_FOUND` (404): Không tìm thấy hoặc không có quyền xem đơn hàng này.
- `LINK_EXPIRED` (410): Link đã được sử dụng hoặc hết hạn sau 10 phút. Mời mở lại từ Bot.
- `RATE_LIMITED` (429): Thao tác quá nhanh, vui lòng thử lại sau ít phút.
- `SERVICE_UNAVAILABLE` (503): Máy chủ tạm thời bận, vui lòng thử lại sau.

---

## 5. Tiêu chuẩn Kỹ thuật & Bảo mật (Checklist)
- [x] Không lưu trữ token hoặc session trong `localStorage` hay `sessionStorage`.
- [x] Dùng `window.history.replaceState` xóa `#token` ngay khi vừa đọc.
- [x] Truyền `x-customer-csrf` trong mọi POST mutation (`/redeem`, `/download`).
- [x] Sử dụng `URL.createObjectURL` cho tệp ZIP tải về và gọi `URL.revokeObjectURL` ngay lập tức để giải phóng RAM.
- [x] Định dạng tiền tệ bằng `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })`.
- [x] Ngày giờ chuẩn hóa theo `Asia/Ho_Chi_Minh`.
- [x] Đạt chuẩn mobile-first: Touch target >= 44px, safe area insets, không ngang tràn màn hình.
- [x] Render text an toàn bằng React, không dùng `dangerouslySetInnerHTML`.
- [x] Kiểm thử tự động: Unit tests cho client/formatters, build verification, E2E flow.

