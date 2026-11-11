# SumiStore Admin — Contract, State Semantics, KPI & Cross-Route Alignment

## 1. Canonical Cross-Domain Responsibility Matrix

| Khu vực Admin | Route | Nguồn dữ liệu chính | Phạm vi nghiệp vụ | Quyền ghi / hành động |
| --- | --- | --- | --- | --- |
| **Đơn hàng** | `/orders` | `/admin/orders`, `/admin/orders/:id`, `/admin/order-resolutions*`, `/admin/catalog/products/:id` | Toàn bộ lifecycle đơn hàng, lọc/sắp xếp/URL state, tra cứu tồn kho catalog thực tế, workflow xử lý & hoàn tiền P17 | `ORDER_RESOLUTION`: Owner-only với evidence + SHA-256 + CAS `version`. Không lặp lại thao tác `retry-delivery` / `manual-review` trong `OrderDetailDrawer` (chuyển sang `/fulfillment` qua deep link có ngữ cảnh). Quick action trong `OrderResolutionDrawer` gọi qua `executeFulfillmentAction`. |
| **Thanh toán** | `/payments` | `/admin/payments`, `/admin/payments/reconciliation`, `/admin/payments/summary`, `/admin/payments/health`, `/admin/payments/:id` | Kiểm toán giao dịch payOS VietQR, xác minh webhook/idempotency, đối soát `PAYMENT_REVIEW` + `FAILED` chưa đóng | Chỉ đọc / kiểm toán. Không phát sinh hành động thanh toán hoặc hoàn tiền trái workflow. Liên kết đọc chéo tới `/orders` và `/fulfillment`. |
| **Vận hành đơn** | `/fulfillment` | `/admin/fulfillment`, `/admin/fulfillment/reconciliation`, `/admin/fulfillment/metrics`, `/admin/fulfillment/health`, `/admin/fulfillment/:orderId` | Hàng đợi mua hàng nhà cung cấp, tiến trình giao Telegram, quyết định can thiệp (`retry-delivery`, `manual-review`), recovery notification | Owner-only đối với `POST /admin/fulfillment/:orderId/retry-delivery` và `manual-review`; xác nhận inline trước khi gửi mutation; server kiểm tra điều kiện an toàn trên DB (`canRetryDeliverySql`, `canManualReviewSql`). |

---

## 2. Canonical Contract Types & Mapping

### 2.1 Payments (`packages/contracts/src/payment.ts` → `packages/payments/src/index.ts` → `order-view.ts`)

- `AdminPaymentListItem = Omit<PaymentView, 'token' | 'checkoutUrl' | 'qrPayload'> & { ... }`:
  - Tuyệt đối không trả callback `token`, `checkoutUrl`, hoặc `qrPayload` về màn Admin.
  - `payosPaymentLinkId`: lấy trực tiếp từ `payments.payos_payment_link_id` (tuyệt đối không gán nhầm `callback_token`).
  - `payosOrderCode`: lấy từ `COALESCE(payments.payos_order_code, payment_intents.order_code)` với check `Number.isSafeInteger`.
  - `safeTransactionRef`: 16 ký tự hex đầu của SHA-256 hash `payments.provider_transaction_id` (`null` nếu chưa phát sinh).
  - `paidAt`: `payments.received_at` (ISO-8601), thay cho fallback giả.
  - `signatureVerified` & `idempotentProcessed`: lấy từ `payment_event_inbox` (`signature_verified`, `processed_at`). Trường hợp không có bản ghi inbox, không suy diễn thành `true` hoặc gán chữ `checksum` trong DTO.
  - `reconciliationReason`: lấy từ sự kiện `payment_events` gần nhất có `next_status = 'PAYMENT_REVIEW'` (hoặc `'PAYMENT_CREATE_FAILED'` khi `status = 'FAILED'`).
  - `customerDisplay` & `customerIdMasked`: chỉ Owner nhận thông tin khách đã mask (vd `88******11`), Admin thường chỉ nhận nhãn giả danh `Khách hàng #<8-ký-tự-đầu-UUID>` và `customerIdMasked: null`.
- `PaymentMetrics`:
  - `totalCount`, `pendingCount`, `pendingAmountVnd`, `paidCount`, `paidAmountVnd`, `expiredCount`, `canceledCount`, `failedCount`, `reviewCount`.
  - Frontend sử dụng `summary.reviewCount` làm nguồn duy nhất cho badge sidebar `paymentReviewCount`, KPI `"Cần đối soát / Lỗi"`, và badge tab `"Hộp thư Đối soát"` (loại bỏ `summary.reconciliationCount` vốn luôn `undefined`, không che lỗi thiếu dữ liệu bằng `|| 0`).

### 2.2 Fulfillment (`packages/contracts/src/fulfillment.ts` → `packages/fulfillment/src/read.ts` → `order-view.ts`)

- `FulfillmentView` mở rộng:
  - `amountVnd`: lấy từ `COALESCE(o.total_snapshot_vnd, o.sale_price_snapshot_vnd::numeric * o.quantity)` (VND nguyên an toàn hoặc `null`).
  - `deliveredAt`: thời điểm `max(delivery_attempts.attempted_at)` với `outcome = 'SENT'` khi `o.fulfillment_state = 'DELIVERED'`.
  - `safeReasonCode` & `safeReasonMessage`: hợp nhất từ `reconciliation_cases.reason_code`, `supplier_purchases.last_error_code`, và `delivery_attempts.error_code` gần nhất (`FAILED` / `UNCERTAIN`).
  - `decisionGuidance`: `FulfillmentDecisionGuidance` (`WAIT_RECONCILING_NO_RETRY` | `DELIVERY_RETRY_ONLY_NO_PURCHASE` | `PURCHASE_FAILED_PREPARE_REFUND` | `DELIVERY_UNCERTAIN_VERIFY_FIRST` | `POLICY_BLOCKED_TEST_MODE` | `NORMAL_AUTOMATIC_FLOW`).
  - `allowedActions`: `{ canRetryDelivery: boolean; canManualReview: boolean }` tính từ SQL predicate chuẩn hóa và chỉ bật khi `role === 'owner'`.
- `FulfillmentDetail.events`: gộp theo thứ tự thời gian tăng dần từ `purchase_events`, `payment_events`, `delivery_attempts`, và `audit_logs` (`RECOVERY_NOTIFICATION_STATE`).

### 2.3 Orders (`packages/contracts/src/admin.ts` → `apps/api/src/admin-read-model.ts` → `order-view.ts`)

- `AdminOrderDto`: bổ sung `customerDisplay`.
- `AdminOrderDetail`: bổ sung `storeProductId`, `payosOrderCode`, `safePaymentRef` (SHA-256 16 hex chars từ `provider_transaction_id`), `deliveredAt`, `safeReasonCode`, `customerDisplay`, `customerIdMasked`, `allowedActions`.
- `AdminOrderPaymentStatus` (`types/dashboard-view.ts`): dùng đúng `'PENDING_PAYMENT' | 'PAID' | 'PAYMENT_EXPIRED' | 'PAYMENT_MISMATCH' | 'PAYMENT_RECONCILING' | 'UNKNOWN'` theo schema DB.
- `AdminReadRepository.orderWhere`: hỗ trợ lọc `search` trực tiếp theo Order UUID / Customer UUID (`o.id = $n::uuid OR o.customer_id = $n::uuid`) ngoài `public_code`, `product_title_snapshot`, và `payos_order_code`.

---

## 3. Shared SQL Predicates & KPI Consistency Rules

| Metric / Inbox | Vị trí định nghĩa | SQL Predicate chuẩn | Ghi chú nhất quán |
| --- | --- | --- | --- |
| **Payment Reconciliation (`PAYMENT_REVIEW_SQL`)** | `packages/payments/src/index.ts` | `i.status = 'PAYMENT_REVIEW' OR (i.status = 'FAILED' AND o.refund_state <> 'REFUNDED' AND NOT EXISTS (SELECT 1 FROM reconciliation_cases rc WHERE rc.order_id = i.order_id AND rc.status = 'RESOLVED'))` | Áp dụng đồng nhất cho `PaymentEngine.metrics()` (`reviewCount`) và `GET /admin/payments/reconciliation` (`attentionOnly: true`). |
| **Payment Pending KPI** | `packages/payments/src/index.ts` | `i.status IN ('PENDING', 'CREATE_PENDING', 'CREATE_UNKNOWN')` | Tính cả `pendingCount` và `pendingAmountVnd` (kiểm tra `Number.isSafeInteger`) trên toàn bộ dataset, không hardcode `0`. |
| **Fulfillment Attention (`FULFILLMENT_ATTENTION_SQL`)** | `packages/fulfillment/src/read.ts` | `o.purchase_state IN ('RECONCILING', 'PURCHASE_FAILED') OR o.fulfillment_state IN ('DELIVERY_FAILED', 'DELIVERY_UNCERTAIN') OR (o.payment_state = 'PAID' AND o.fulfillment_state <> 'DELIVERED' AND o.refund_state = 'NONE' AND o.created_at < now() - interval '5 minutes')` | Áp dụng đồng nhất cho `metrics().reviewCount`, trường `needsAttention`, và `GET /admin/fulfillment/reconciliation`. |
| **Can Retry Delivery (`canRetryDeliverySql`)** | `packages/fulfillment/src/read.ts`, tái sử dụng ở `admin-read-model.ts` & `order-resolution.ts` | `o.payment_state = 'PAID' AND s.state = 'PURCHASED' AND o.fulfillment_state = 'DELIVERY_FAILED' AND o.refund_state = 'NONE'` + tồn tại worker job `DELIVERY` `FAILED` phase `P08_LIVE` + còn part `PENDING` + không có `STARTED`/`UNCERTAIN` attempt | Đảm bảo `/orders/:id`, `/fulfillment/:orderId`, `/order-resolutions/:id` và `OrderResolutionService` khớp 100%, chặn `DELIVERY_UNCERTAIN`. |
| **Can Manual Review (`canManualReviewSql`)** | `packages/fulfillment/src/read.ts`, tái sử dụng ở `admin-read-model.ts` & `order-resolution.ts` | `o.payment_mode = 'LIVE' AND o.fulfillment_state <> 'DELIVERED'` + có worker job `PURCHASE`/`DELIVERY` không ở `RUNNING` + (`case.status IS DISTINCT FROM 'OPEN'` hoặc còn job `QUEUED`) | Đảm bảo chỉ các case hợp lệ mới hiện nút hành động ở Frontend và được Backend chấp nhận (`409` nếu xung đột trạng thái, `403` nếu không phải Owner). |
| **Orders Attention Badge** | `apps/api/src/admin-read-model.ts` + `apps/admin/src/app/orders/page.tsx` | Truy vấn `GET /admin/orders?status=ATTENTION&limit=1` để lấy `total` toàn cục | Tab `Cần chú ý` và `AdminShell` dùng tổng toàn bộ DB thay vì đếm trên lát cắt 25 dòng của trang hiện tại. |

---

## 4. URL Query State & Cross-Page Deep Link Contract

| Route | URL Parameters được đồng bộ 2 chiều (hỗ trợ Refresh / Back / Forward) | Deep Link chuẩn giữa 3 trang |
| --- | --- | --- |
| `/orders` | `tab` (`resolutions`), `search`, `status`, `sort`, `dir`, `page`, `resolutionStatus`, `overdue`, `resolutionPage`, `order`, `orderId` | `/orders?order=<publicCode>` (hoặc `orderId=<uuid>`) tự động tra cứu và mở `OrderDetailDrawer`; `/orders?tab=resolutions&orderId=<uuid>` mở `OrderResolutionDrawer`. Hiển thị cảnh báo rõ ràng nếu đơn không tồn tại. |
| `/payments` | `tab` (`reconciliation`), `status`, `search`, `page`, `order` | `/payments?order=<publicCode>&search=<publicCode>` tự động lọc & mở `PaymentDetailDrawer` cho giao dịch khớp (ưu tiên bản ghi gần nhất). |
| `/fulfillment` | `tab` (`reconciliation`), `status`, `search`, `page`, `order`, `orderId` | `/fulfillment?order=<publicCode>&orderId=<uuid>` tự động mở `FulfillmentDetailDrawer` theo `orderId` hoặc tra cứu theo `publicCode`. |

