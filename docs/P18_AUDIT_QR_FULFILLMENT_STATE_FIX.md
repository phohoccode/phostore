# P18 — Audit QR Telegram và trạng thái bàn giao Website

Ngày audit: 15/11/2026. Phạm vi chỉ dùng code và isolated PostgreSQL test database; không đọc/sửa production và không tạo thanh toán thật.

## Kết luận

Đã xác nhận hai lỗi trong code.

1. Checkout LIVE coi `PAYMENT_REVIEW` và một số `create_outcome` bất kể hạn thanh toán là đơn có thể reuse. Khi người dùng mở phiên mua mới, truy vấn `ORDER BY i.created_at DESC LIMIT 1` trả về attempt cũ; bot vì vậy hiển thị mã đơn/QR context của attempt đang đối soát. Đây là nguyên nhân phù hợp với ảnh Telegram.
2. Customer delivery query dùng `payment_state`, `purchase_state`, `refund_state` để tính `access` nhưng không SELECT các cột đó. Projection rơi vào chuỗi rỗng và phân loại sai tiến trình giao hàng. UI account cũng dùng một banner review chung, làm lỗi giao hàng trông giống payment reconciliation.
3. Read-only kiểm tra đơn `SSDC628E24E10B0E6C` cho thấy `PAID + PURCHASED + DELIVERY_FAILED`, artifact mã hóa tồn tại (4552 bytes), purchase đã hoàn tất một lần, nhưng delivery part đầu tiên thất bại với `USER_UNAVAILABLE`. Đơn có `sales_channel='WEBSITE'` và owner snapshot `web:<hash>`, nhưng worker cũ vẫn gọi Telegram transport; vì vậy Website không thể nhận ZIP dù dữ liệu nguồn đã có.

Các phần webhook payOS, ownership callback, idempotency key, DB lock, signed webhook và không blind retry đã có cơ chế bảo vệ; không thay đổi các bất biến đó.

## Thay đổi

- `packages/payments/src/index.ts`
  - Chỉ reuse attempt LIVE khi status là `CREATE_PENDING`, `CREATE_UNKNOWN` hoặc `PENDING`, cancellation state là `NONE`, và cửa sổ thanh toán còn hạn.
  - Attempt `PAYMENT_REVIEW`, `CREATE_UNKNOWN` đã hết hạn, hoặc PENDING đang hủy không bao giờ được trả về như QR mới. Checkout trả `PAYMENT_RECONCILIATION_REQUIRED` để người dùng kiểm tra attempt cũ/support.
  - Bot đánh dấu checkout từ draft xác nhận mới bằng `forceNewOrder`; checkout đó luôn tạo order + payment intent mới. Attempt cũ vẫn giữ nguyên để đối soát, không bị reuse hay retry mù. Cùng callback/idempotency key cũ vẫn idempotent và không tạo bản ghi thứ hai. Các luồng gọi engine khác vẫn giữ cơ chế reuse active intent mặc định.
  - Cùng idempotency key không làm blind retry với attempt đã cần reconciliation.
- `apps/bot/src/bot.ts`
  - Draft xác nhận mới truyền cờ tạo order mới nên bot gửi QR của attempt mới; chỉ callback/idempotency cũ hoặc đơn đang hủy mới hiện hướng dẫn đối soát.
- `apps/api/src/customer-dashboard.ts`
  - Delivery projection lấy đủ các trục payment/purchase/fulfillment/refund trước khi tính `AVAILABLE`, `PROCESSING`, `REVIEW`.
- `apps/admin/src/app/account/orders/[id]/page.tsx`
  - Tách review payment, purchase và delivery. Order `PAID + PURCHASED + NOT_READY` hiển thị đang bàn giao; `DELIVERY_FAILED` hiển thị hỗ trợ giao sản phẩm.
- `apps/admin/src/components/customer-auth/account-payment-card.tsx`
  - Paid nhưng chưa giao không còn câu “có thể tải ngay”; chỉ order delivered mới nói tài nguyên sẵn sàng.
- `packages/fulfillment/src/index.ts`
  - Website delivery không gọi Telegram. Worker ghi nhận delivery part bằng marker nội bộ `WEB:<fulfillment_id>:<part_no>`, chuyển artifact sang `DELIVERED` và vẫn giữ Telegram retry/uncertain flow riêng.
  - Job Website cũ đã `FAILED/USER_UNAVAILABLE` được claim lại an toàn; không retry supplier purchase.
- `apps/api/src/customer-dashboard.ts`, `packages/customer/src/order-access.ts`
  - Download eligibility chấp nhận marker Website nội bộ cùng với Telegram message ID số; mọi gate payment/purchase/fulfillment/owner/ZIP vẫn giữ nguyên.

## Test evidence

- `packages/payments/src/index.test.ts`: test attempt reconciliation hết hạn không được reuse, không có QR mới, provider create chỉ chạy một lần — **PASS**.
- `apps/api/src/customer-dashboard.test.ts`: `PAID + PURCHASED + NOT_READY` trả `PROCESSING`/delivery `PROCESSING`, không phải review — **PASS**.
- Admin customer/status tests — **98/98 PASS**.
- `pnpm lint` — **PASS**.
- `pnpm typecheck` — **PASS** cho config, contracts, database, payOS, catalog, customer, payments, fulfillment, bot, worker, admin và API.
- Fulfillment suite với môi trường test cô lập (`NODE_ENV=test`, runtime disabled): **47/47 PASS**.
- API customer targeted suite với môi trường test cô lập: các test dashboard/delivery/download liên quan **PASS**.

Test provider chỉ là fixture trong test suite. Không có credential, QR payload thật, token, JSON sản phẩm hay dữ liệu production trong log/báo cáo.

## Triển khai và kiểm tra an toàn

1. Deploy API/payment package, bot và admin cùng version; không chạy migration vì thay đổi này không cần schema mới.
2. Restart worker/bot theo runbook hiện có, giữ nguyên payment mode và webhook secret.
3. Với một user test được phép, chọn sản phẩm → số lượng → xác nhận. Xác minh mã đơn mới, số tiền, hạn và QR thuộc cùng attempt.
4. Dùng một attempt test ở `PAYMENT_REVIEW`/unknown trong isolated environment; xác minh bot không gửi QR cũ và hiển thị hướng dẫn kiểm tra đơn cũ.
5. Đối chiếu read-only các cột `payment_state`, `purchase_state`, `fulfillment_state` của một order paid đang giao; website phải ghi đã thanh toán và đang bàn giao, không ghi payment reconciliation.
6. Deploy/restart worker sau bản sửa; với đơn Website hiện tại, worker sẽ tự claim job `DELIVERY` cũ có `USER_UNAVAILABLE`, hoàn tất delivery nội bộ và không tạo supplier purchase mới. Sau đó kiểm tra `GET /customer/orders/:id/delivery` trả `AVAILABLE`, rồi tải ZIP bằng phiên customer đã xác thực.

Không thực hiện thao tác tạo thanh toán thật, mua nguồn thật hoặc sửa dữ liệu production trong audit này.
