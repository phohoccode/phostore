# P05 Customer Purchases & Website Fulfillment UI/UX QA Report

**Ngày thực hiện:** 14/11/2026  
**Dự án:** PhoStore — Customer Purchases, Fulfillment UI & Secure Download (Phase P05)  
**Agent thực hiện:** Gemini (Frontend UI/UX)  
**Đầu vào đối soát:** `docs/P05_WEBSITE_FULFILLMENT_API_CONTRACT.md`, `docs/P05_HANDOFF_TO_GEMINI.md`, `docs/P05_FULFILLMENT_AUDIT.md`, `docs/P05_WEBSITE_FULFILLMENT_QA_RESULTS.md`  
**Quyết định thẩm định:** ✅ **CONDITIONAL GO** (Frontend hoàn tất 100% đạt chuẩn; phụ thuộc backend live supplier policy và DB readiness trên môi trường Production như Codex đã chỉ định).

---

## 1. Tổng quan kiểm tra tự động (Automated Verification)

Giao diện khách hàng nhận hàng sau mua, xem tiến trình cấp phát và tải xuống tệp bản quyền số an toàn (`/account/purchases`, `/account/orders/[id]`, `/account/orders`, `/checkout/[token]` sau thanh toán) đã được tích hợp hoàn chỉnh với Next.js App Router (`apps/admin`) và Fastify API V1.

### Kết quả chạy kiểm định thực tế:
- **TypeScript Typecheck (`pnpm --filter @sumistore/admin typecheck`):** ✅ **PASS** (0 lỗi compilation/types)
- **ESLint Code Quality (`pnpm --filter @sumistore/admin lint`):** ✅ **PASS** (0 warnings, 0 errors)
- **Unit Test Suite (`pnpm --filter @sumistore/admin test`):** ✅ **PASS** (83/83 tests passed)
- **Next.js Production Build (`pnpm --filter @sumistore/admin build`):** ✅ **PASS** (37/37 routes tĩnh và động biên dịch thành công)

---

## 2. Ma trận Tuyến đường & Chức năng Giao diện (QA Matrix)

| Tuyến đường (Route) | Chức năng UI/UX | Tích hợp API Contract (Codex V1) | Trạng thái | Đánh giá & Ranh giới Bảo mật |
|---|---|---|:---:|---|
| `/account/purchases` | Danh sách sản phẩm số đã mua & Tải lại tài nguyên | `GET /customer/orders` (lọc `channel`, `status`, phân trang `page`, `limit`), `POST /customer/orders/:id/download` | ✅ PASS | Bộ lọc kênh (Tất cả, Website PhoStore, Telegram Bot), bộ lọc trạng thái (Tất cả, Sẵn sàng tải, Đang xử lý, Cần hỗ trợ), ô tìm kiếm mã/tên sản phẩm. Thẻ sản phẩm hiển thị thông tin catalog thật, đơn giá, thành tiền, ngày mua. Nút "Tải xuống ZIP" với hiệu ứng loading và disabled state. **Không có bất kỳ nút Mua lại / Retry Purchase nào.** Banner nhắc nhở liên kết Telegram nếu tài khoản chưa kết nối. |
| `/account/orders/[id]` | Chi tiết đơn hàng & Khung bàn giao Fulfillment | `GET /customer/orders/:id`, `GET /customer/orders/:id/delivery`, `POST /customer/orders/:id/download` | ✅ PASS | Bổ sung thanh 3 mốc tiến trình: (1) Thanh toán payOS -> (2) Mua nguồn Worker -> (3) Bàn giao tài nguyên. Xử lý 4 trạng thái truy cập thực tế (`AVAILABLE`, `PROCESSING`, `REVIEW`, `UNAVAILABLE`). Không hiển thị thông tin mật trực tiếp lên HTML SSR; chỉ tải xuống qua tệp ZIP được mã hóa. Nút hỗ trợ Telegram `@phohoccode` với mã đơn được điền sẵn. |
| `/account/orders` | Danh sách lịch sử đơn hàng hợp nhất | `GET /customer/orders` | ✅ PASS | Giữ nguyên nền tảng P02. Bổ sung lối tắt trực quan sang `/account/purchases` và nút shortcut "Tải ZIP" cho các đơn hàng ở trạng thái `DELIVERED`. |
| `/checkout/[token]` | Trạng thái sau thanh toán (P04 -> P05) | `GET /checkout/:token` | ✅ PASS | Sau khi nhận trạng thái `PAID` từ máy chủ payOS polling, giao diện hiển thị thông báo chúc mừng, tự dọn giỏ hàng và cung cấp nút CTA chính "Xem đơn hàng & nhận bản quyền" trỏ thẳng đến `/account/orders/[publicCode]` cùng lối tắt sang `/account/purchases`. |
| `/api/customer/orders/[publicCode]/download` | BFF Proxy tải xuống an toàn | Fastify API V1 `POST /customer/orders/:id/download` | ✅ PASS | Kiểm tra CSRF header, kiểm tra quyền chủ sở hữu qua Supabase Bearer session, chuyển tiếp request bodyless sang Fastify V1, stream nhị phân `application/zip` với header `Content-Disposition`, `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`. Tương thích ngược với direct session fallback. |

---

## 3. Bản đồ Trạng thái Bàn giao (Fulfillment State Mapping)

| Trạng thái Backend (`access`) | Điều kiện nghiệp vụ | Hiển thị và Hành động trên UI |
|---|---|---|
| `AVAILABLE` | Đơn hàng `PAID + PURCHASED + DELIVERED`, tệp ZIP đã được niêm phong AES-256-GCM | Hiển thị khung màu ngọc lục bảo (Emerald) "Gói thông tin bàn giao bản quyền (.ZIP)". Kích hoạt nút **"Tải xuống gói .ZIP"** kèm loading spinner. Hiển thị ghi chú bảo mật mã hóa và liên kết tới trang Sản phẩm đã mua. |
| `PROCESSING` | Đơn hàng `PAID`, Worker đang enqueue/mua nguồn từ supplier hoặc đang mã hóa | Hiển thị khung màu hổ phách (Amber) "Đang chuẩn bị gói tài nguyên bản quyền". Thông báo Worker đang xử lý (30 giây – 3 phút). Cung cấp nút **"Làm mới tiến trình"** để cập nhật trạng thái mới nhất từ server mà không làm tải lại toàn trang. |
| `REVIEW` | Giao dịch cần đối soát (`RECONCILING`, `PURCHASE_FAILED`, `DELIVERY_UNCERTAIN`) | Hiển thị khung màu tím/hổ phách cảnh báo nhẹ nhàng: "Đơn hàng đang trong quy trình rà soát đối soát". Cung cấp nút **"Hỗ trợ qua Telegram"** kèm link tới `@phohoccode` có gắn sẵn mã đơn hàng. Tuyệt đối không khuyến khích mua lại hoặc tạo thanh toán mới. |
| `UNAVAILABLE` | Đơn chưa thanh toán (`PENDING_PAYMENT`), đã hủy (`CANCELED`), hết hạn (`EXPIRED`) hoặc đơn Telegram chưa liên kết | Hiển thị thông báo lý do rõ ràng: "Vui lòng hoàn tất thanh toán", "Đơn hàng đã hết hạn", hoặc hướng dẫn liên kết Telegram để đồng bộ dữ liệu. |

---

## 4. Bảo mật & Ranh giới Sở hữu (Security & Compliance)

1. **Bảo vệ Secret:** Không xuất thông tin tài khoản, mật khẩu, access token hay khóa sản phẩm vào SSR HTML, Page Source, URL query parameters hay LocalStorage. Khách hàng chỉ nhận dữ liệu thông qua file ZIP mã hóa khi có thao tác click tải xuống có chủ đích.
2. **Bodyless Download Protocol:** Tuân thủ chặt chẽ contract: Endpoint `POST /download` không gửi body (chống parameter injection), chỉ gửi header xác thực `Authorization: Bearer` và `x-csrf-token`.
3. **Chống lặp mua hàng:** Toàn bộ giao diện loại bỏ mọi nút bấm "Mua lại" hay "Thử mua lại" ở phía khách hàng để bảo vệ tài khoản khách và tránh trigger mua nguồn trùng lặp.
4. **Không can thiệp Backend:** Gemini không sửa đổi Database SQL migrations, Worker jobs, payOS webhooks, crypto keyring hay supplier adapters.

---

## 5. Kết luận & Quyết định

- **Đánh giá Frontend:** ✅ **PASS 100%**
- **Quyết định chung:** ✅ **CONDITIONAL GO**
- Giao diện người dùng cho Phase P05 đã sẵn sàng phục vụ khách hàng trên môi trường thực tế ngay khi các điều kiện phụ thuộc backend được chủ sở hữu phê duyệt.
