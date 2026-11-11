# SumiStore Admin — Báo cáo Sửa lỗi Toàn diện Đơn hàng · Thanh toán · Vận hành đơn

## 1. Tóm tắt Nguyên nhân Gốc rễ đã Xác nhận & Xử lý

Qua đối chiếu trực tiếp mã nguồn UI → BFF → API → PostgreSQL repositories và kiểm thử tích hợp trên schema độc lập, các sai lệch chính đã được xác nhận và khắc phục triệt để:

1. **Thanh toán (`/payments`)**:
   - **Lệch badge & hộp thư đối soát**: `apps/admin/src/app/payments/page.tsx` truyền `summary.reconciliationCount` (không tồn tại trong `PaymentMetrics`), làm ẩn badge sidebar, trong khi `packages/payments/src/index.ts` chỉ đếm `PAYMENT_REVIEW` ở `/admin/payments/reconciliation` và bỏ sót các giao dịch `FAILED` chưa được đóng/hoàn tiền.
   - **KPI bị hardcode `0`**: `pendingCount`, `pendingAmountVnd`, `expiredCount` trước đây bị gán cứng `0` trên UI. Đã chuyển sang aggregation PostgreSQL thật theo toàn bộ tập dữ liệu (`PENDING`, `CREATE_PENDING`, `CREATE_UNKNOWN`, `EXPIRED`, `CANCELED`, `FAILED`, `PAID`).
   - **DTO & Bảo mật thông tin**: `AdminPaymentListItem` trước đây giao với `PaymentView` qua `...this.view(r)` nên vô tình làm lộ `callback_token` (dưới key `token`), cũng như làm UI gán nhầm `payosOrderCode`, `payosPaymentLinkId`, `safeTransactionRef`, `signatureVerified`, `idempotentProcessed`, và chuỗi giả `'Chưa cung cấp'`. Đã tách `AdminPaymentListItem = Omit<PaymentView, 'token' | 'checkoutUrl' | 'qrPayload'>`, bổ sung lookup `payments` + `payment_event_inbox` + `payment_events`, hash SHA-256 `safeTransactionRef`, và mask/ẩn danh khách hàng theo role (`owner` vs `admin`).
   - **Sai tên trạng thái chờ thanh toán**: UI dùng `'PENDING_PAYMENT'` thay cho tập trạng thái hợp lệ của `PaymentStatus` (`PENDING`, `CREATE_PENDING`, `CREATE_UNKNOWN`).

2. **Vận hành đơn (`/fulfillment`)**:
   - **Thiếu tab Đối soát & KPI không đồng nhất**: Bổ sung tab `"Cần xử lý & Đối soát"` nối đúng endpoint `/admin/fulfillment/reconciliation` (hỗ trợ `search`), hợp nhất predicate `FULFILLMENT_ATTENTION_SQL` giữa `metrics().reviewCount`, `needsAttention`, và queue đối soát.
   - **Thiếu bộ lọc & trường chi tiết thật**: Bộ lọc trạng thái nay phủ đủ 10 trạng thái `FulfillmentStatus`; DTO bổ sung `amountVnd`, `deliveredAt`, `safeReasonCode`, `safeReasonMessage`, `decisionGuidance`, `refundState`, `reconciliationCaseStatus`, và `allowedActions` (`canRetryDeliverySql`, `canManualReviewSql`).
   - **An toàn thao tác & `DELIVERY_UNCERTAIN`**: Chia sẻ policy qua `@/lib/fulfillment-actions.ts`, bổ sung xác nhận inline trước `retry-delivery` và `manual-review`, vô hiệu hóa nút thử giao lại đối với `DELIVERY_UNCERTAIN` cả ở Backend (`409`) lẫn UI với cảnh báo kiểm tra trước khi hành động.

3. **Đơn hàng (`/orders`)**:
   - **Trùng lặp thao tác & nút kiểm tra tồn kho giả**: `OrderDetailDrawer` từng giữ bản sao logic `retryDelivery` / `manualReview` và nút `"Kiểm tra tồn kho"` chỉ điều hướng sang `/products?search=...`. Đã gỡ bỏ hoàn toàn thao tác vận hành trùng khỏi `OrderDetailDrawer`, thay bằng deep link ngữ cảnh sang `/fulfillment?order=...&orderId=...`, và nối `"Kiểm tra tồn kho"` trực tiếp tới `getCatalogProduct(storeProductId)` + tùy chọn đồng bộ live (`PRODUCT`) qua `triggerCatalogSync` + `pollCatalogSyncRun` (chỉ Owner), hiển thị rõ trạng thái loading/error/`SupplierStockBadge`/`UNKNOWN`.
   - **Lỗi không mở được Drawer Hoàn tiền từ Tab 1 & Đếm sai badge**: `<OrderResolutionDrawer />` trước đây chỉ được mount trong nhánh JSX của Tab 2 (`resolutions`), khiến nút `"Xử lý & Hoàn tiền"` trên Tab 1 không mở được drawer. Đã đưa drawer ra ngoài để hoạt động từ cả hai tab; đồng thời thay biến đếm attention cục bộ trên lát cắt 25 dòng bằng `GET /admin/orders?status=ATTENTION&limit=1`.
   - **Đồng bộ URL & Tìm kiếm**: Hỗ trợ đồng bộ URL 2 chiều cho `tab`, `search`, `status`, `sort`, `dir`, `page`, `resolutionStatus`, `overdue`, `resolutionPage`, `order`, `orderId`; hỗ trợ tìm kiếm trực tiếp theo Order/Customer UUID trên PostgreSQL; tự động mở drawer từ deep link với fallback thông báo an toàn nếu đơn không tồn tại.

---

## 2. Danh sách File đã Chỉnh sửa & Tạo mới

### Contracts & Backend (`packages/` & `apps/api/`)
- [packages/contracts/src/payment.ts](../../packages/contracts/src/payment.ts) — `AdminPaymentListItem` (loại bỏ `token`, `checkoutUrl`, `qrPayload`), mở rộng trường đối soát/kênh/khách hàng, `PaymentMetrics`, `PaymentDataProvider.getReconciliationQueue`.
- [packages/contracts/src/fulfillment.ts](../../packages/contracts/src/fulfillment.ts) — Export `FulfillmentDecisionGuidance`, `FulfillmentAllowedActions`, mở rộng `FulfillmentView`, `FulfillmentDataProvider.getFulfillmentReconciliation`.
- [packages/contracts/src/admin.ts](../../packages/contracts/src/admin.ts) — `AdminOrderDto.customerDisplay`, mở rộng `AdminOrderDetail` (`storeProductId`, `payosOrderCode`, `safePaymentRef`, `deliveredAt`, `safeReasonCode`, `customerDisplay`, `customerIdMasked`, `allowedActions`), `AdminOrderResolutionDto.allowedActions`.
- [packages/payments/src/index.ts](../../packages/payments/src/index.ts) — `PAYMENT_REVIEW_SQL`, join `customers`/`payment_event_inbox`/`payment_events`, loại bỏ leak `callback_token`, tính đủ `PaymentMetrics` bằng số nguyên an toàn, lọc theo `order_code` & `attentionOnly`, masking theo role.
- [packages/fulfillment/src/read.ts](../../packages/fulfillment/src/read.ts) — Export `FULFILLMENT_ATTENTION_SQL`, `canRetryDeliverySql`, `canManualReviewSql`, tính `amountVnd`, `deliveredAt`, `decisionGuidance`, gộp `delivery_attempts` vào timeline và đồng bộ `metrics().reviewCount`.
- [apps/api/src/payment-routes.ts](../../apps/api/src/payment-routes.ts) — Truyền `role` và dùng `attentionOnly: true` cho `/admin/payments/reconciliation`.
- [apps/api/src/fulfillment-routes.ts](../../apps/api/src/fulfillment-routes.ts) — Truyền `role` vào `FulfillmentReadRepository.list` và `detail`.
- [apps/api/src/admin-read-model.ts](../../apps/api/src/admin-read-model.ts) — Tái sử dụng `canRetryDeliverySql`/`canManualReviewSql`, tìm kiếm UUID, join `store_products`/`customers`/`reconciliation_cases`/`delivery_attempts`, map timeline `DELIVERY_*` và role gating.
- [apps/api/src/admin-read-routes.ts](../../apps/api/src/admin-read-routes.ts) — Truyền `role` từ phiên admin cho danh sách và chi tiết đơn hàng.
- [apps/api/src/order-resolution.ts](../../apps/api/src/order-resolution.ts) — Tái sử dụng canonical SQL predicates từ `@sumistore/fulfillment` cho `allowedActions`.

### BFF & Admin App (`packages/admin-server/` & `apps/admin/`)
- [packages/admin-server/src/index.ts](../../packages/admin-server/src/index.ts) & [apps/admin/src/app/api/admin/[...path]/route.ts](../../apps/admin/src/app/api/admin/%5B...path%5D/route.ts) — Forward `search` cho `/admin/fulfillment/reconciliation`.
- [apps/admin/src/lib/admin-data-provider.ts](../../apps/admin/src/lib/admin-data-provider.ts) — Đồng bộ signature `getFulfillmentReconciliation({ search })`.
- [apps/admin/src/lib/admin-display.ts](../../apps/admin/src/lib/admin-display.ts) & [apps/admin/src/lib/formatters.ts](../../apps/admin/src/lib/formatters.ts) — Chuẩn hóa nhãn timeline/reason code, `formatOrderPaymentStateLabel`, `getPaymentReconciliationMeta`.
- [apps/admin/src/types/dashboard-view.ts](../../apps/admin/src/types/dashboard-view.ts) — Đồng bộ `OrderStatus = AdminOrderState`, `PaymentState = AdminOrderPaymentStatus` (bỏ `PENDING_PAYMENT` sai ở Payments), `PaymentsSummary`, `FulfillmentUiRow`.
- [apps/admin/src/lib/fulfillment-actions.ts](../../apps/admin/src/lib/fulfillment-actions.ts) — Policy & action executor dùng chung (`getFulfillmentActionAvailability`, `executeFulfillmentAction`).
- [apps/admin/src/components/OperationalTimeline.tsx](../../apps/admin/src/components/OperationalTimeline.tsx) — Component timeline dùng chung cho cả 3 màn hình và `OrderResolutionDrawer`.
- [apps/admin/src/lib/order-view.ts](../../apps/admin/src/lib/order-view.ts) — Đồng bộ `orderView`, `paymentView`, `mapPaymentsSummary`, `fulfillmentView`, `getPaidUndeliveredReason` và sắp xếp timeline tăng dần theo thời gian.
- [apps/admin/src/components/StatusBadge.tsx](../../apps/admin/src/components/StatusBadge.tsx) — Đồng bộ `PaymentStatusBadge` theo `PaymentState`.
- [apps/admin/src/components/OrdersTable.tsx](../../apps/admin/src/components/OrdersTable.tsx) — Thêm `<select>` lọc đủ toàn bộ `AdminOrderState` đồng bộ với quick pills, hỗ trợ clear search và nhận `attentionCount` toàn cục.
- [apps/admin/src/components/OrderDetailDrawer.tsx](../../apps/admin/src/components/OrderDetailDrawer.tsx) — Gỡ thao tác vận hành trùng lặp, deep link ngữ cảnh tới `/fulfillment` và `/payments`, nút `"Kiểm tra tồn kho"` gọi Catalog API thật, `<OperationalTimeline />`, thay fallback giả bằng `'—'`.
- [apps/admin/src/components/OrderResolutionDrawer.tsx](../../apps/admin/src/components/OrderResolutionDrawer.tsx) — Gọi quick retry qua `executeFulfillmentAction` + xác nhận inline, `<OperationalTimeline />`, deep link tới `/fulfillment`.
- [apps/admin/src/components/PaymentDetailDrawer.tsx](../../apps/admin/src/components/PaymentDetailDrawer.tsx) & [apps/admin/src/app/payments/page.tsx](../../apps/admin/src/app/payments/page.tsx) — KPI thật, đối soát `PAYMENT_REVIEW` + `FAILED`, URL sync + `?order=`, `paymentReviewCount={summary ? summary.reviewCount : undefined}`.
- [apps/admin/src/components/FulfillmentDetailDrawer.tsx](../../apps/admin/src/components/FulfillmentDetailDrawer.tsx) & [apps/admin/src/app/fulfillment/page.tsx](../../apps/admin/src/app/fulfillment/page.tsx) — Tab đối soát, bộ lọc 10 trạng thái, `decisionGuidance`, cảnh báo `DELIVERY_UNCERTAIN`, xác nhận inline, URL sync + deep link.
- [apps/admin/src/app/orders/page.tsx](../../apps/admin/src/app/orders/page.tsx) — Đồng bộ URL đầy đủ, reset phân trang khi search đổi, global attention count thật, mount `OrderResolutionDrawer` ngoài tab, deep link `?order=`/`?orderId=`.

### Tests Đã Bổ sung / Cập nhật
- [apps/admin/src/lib/order-view.test.ts](../../apps/admin/src/lib/order-view.test.ts) — Unit test mapper, zero/null KPI, redaction, role/policy gating, sorting timeline.
- [apps/api/src/admin-operational-sync.test.ts](../../apps/api/src/admin-operational-sync.test.ts) — Integration test PostgreSQL + Fastify routes đo query count, kiểm chứng KPI thật, reconciliation parity, `DELIVERY_UNCERTAIN` guard `409`, role `403`, và secret/PII redaction.
- [tests/browser/orders-isolated.mjs](../../tests/browser/orders-isolated.mjs) & [tests/browser/operational-routes-isolated.mjs](../../tests/browser/operational-routes-isolated.mjs) — Đồng bộ selector và assertion với contract mới.
- [apps/bot/src/p03.test.ts](../../apps/bot/src/p03.test.ts) — Cập nhật 2 test truy vấn `callback_token` từ `payment_intents` thay cho `AdminPaymentListItem.token` (do đã loại bỏ `token` khỏi Admin DTO để tránh rò rỉ token khách hàng).

---

## 3. Hành vi Nhạy cảm & Invariants được Bảo toàn

- **PayOS & Payment Ledger**: Không tạo thanh toán/hoàn tiền giả; webhook idempotency và xác thực chữ ký từ `payment_event_inbox` giữ nguyên; callback `token`, `checkoutUrl`, `qrPayload`, `provider_transaction_id` thô không bao giờ xuất hiện trong API Admin.
- **Role & Ownership Guards**: Chỉ `OWNER` được phép gọi `retry-delivery`, `manual-review`, live product catalog sync, và các chuyển trạng thái hoàn tiền P17 (`403` cho non-owner trên server). `ADMIN` chỉ nhận nhãn giả danh `Khách hàng #<8-hex>` và `customerIdMasked: null`.
- **State Machine & Concurrency**: Các ràng buộc PostgreSQL (`0003`, `0007`, `0012`, `0026`), worker lease fencing, CAS revision `409` trên P17, và chặn thử giao lại cho `DELIVERY_UNCERTAIN` hoạt động hoàn toàn ở server.
