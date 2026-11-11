# SumiStore Admin — Ma trận QA 3 Màn hình Vận hành (Đơn hàng · Thanh toán · Vận hành đơn)

## 1. Ma trận Kiểm thử Tự động (Unit, PostgreSQL Integration & Build Gates)

| Hạng mục kiểm tra | Lệnh thực thi (Isolated Mode) | Kết quả | Chi tiết xác minh |
| --- | --- | --- | --- |
| **TypeScript Workspace (16 projects)** | `pnpm typecheck` | **PASS (Exit 0)** | Toàn bộ 16 packages (`contracts`, `payments`, `fulfillment`, `admin-server`, `api`, `bot`, `worker`, `admin`, ...) biên dịch không lỗi type, bao gồm `order-view.test.ts` và `p03.test.ts`. |
| **ESLint Root + Admin Next Lint** | `pnpm lint` & `pnpm --filter @sumistore/admin lint` | **PASS (Exit 0)** | Không có ESLint warning hoặc error (`apps/api`, `apps/bot`, `apps/worker`, `packages`, `tests`, `apps/admin`). |
| **Production Workspace Build** | `pnpm build` | **PASS (Exit 0)** | Build sạch 16 packages và Next.js (`17/17` static/dynamic routes, `apps/admin`: `/orders`, `/payments`, `/fulfillment`, `/api/admin/[...path]`). |
| **Admin Unit Tests** | `pnpm --filter @sumistore/admin test` | **PASS (17/17)** | Bao gồm `order-view.test.ts` (6 subtests: `mapPaymentsSummary` zero/null, `paymentView`, `fulfillmentView` `DELIVERY_UNCERTAIN` + timeline sort, `orderView`, `getFulfillmentActionAvailability` Owner vs Admin, `getPaidUndeliveredReason`). |
| **Cross-Route PostgreSQL & API Integration** | `apps/api/src/admin-operational-sync.test.ts` (qua `pnpm test`) | **PASS (66/66 trong `@sumistore/api`)** | Xác minh `PAYMENT_REVIEW` + `FAILED` chưa đóng trong `/payments/reconciliation` và `summary.reviewCount`; loại `FAILED` đã `RESOLVED` hoặc `REFUNDED`; `pendingCount`/`pendingAmountVnd`/`expiredCount` thật; tách `payosPaymentLinkId` khỏi `callback_token` (và không rò rỉ `token`); hash `safeTransactionRef`; `signatureVerified`/`idempotentProcessed`; parity `/fulfillment/metrics` vs `/fulfillment/reconciliation`; `DELIVERY_UNCERTAIN` `409` khi retry; `403` cho non-owner; role-gated customer display & masked ID; `UUID` search & parity `allowedActions` giữa `/orders/:id`, `/fulfillment/:id`, `/order-resolutions/:id`. |
| **Toàn bộ Test Suite Monorepo** | `pnpm test` (`node scripts/test-isolated.mjs`) | **PASS (391/391, 0 failed)** | `security` 5/5, `config` 12/12, `admin-server` 16/16, `payos` 14/14, `sumistore` 28/28, `database` 12/12, `catalog` 26/26, `customer` 12/12, `payments` 22/22, `fulfillment` 45/45, `bot` 68/68, `admin` 17/17, `api` 66/66, `worker` 48/48. |

---

## 2. Kết quả Browser E2E Isolated (Headless Chromium + Local Stack)

> Lưu ý phạm vi: Các bài test trình duyệt dưới đây chạy trên stack cách ly (`tests/browser/isolated-stack.mjs`, `TEST_ONLY`, DB schema tạm, `PAYMENT_RUNTIME_MODE=disabled`, `PURCHASE_RUNTIME_MODE=disabled`). Chưa chạy E2E trên môi trường production thật để tránh chạm dữ liệu live.

| Spec Browser QA | Lệnh chạy | Kết quả | Phạm vi xác nhận |
| --- | --- | --- | --- |
| **Đơn hàng (`/orders`) E2E** | `pnpm exec tsx tests/browser/orders-isolated.mjs` | **PASS (`PASS_ACTIONS_ONLY`, 7/7 bước)** | Đăng nhập thật & phân trang DB cách ly; sort số tiền trước phân trang server; keyboard sorting & Next/Prev phân trang; search server `QA-30`, mở `OrderDetailDrawer`, kiểm tra focus initial/trap/return, link `Mở Vận hành đơn` và không có nút trùng `Thử giao lại`; đồng bộ `<select>` `combobox` ↔ pill `Chờ thanh toán` ↔ reload URL giữ state; hiển thị lỗi `503` khi refresh thất bại & nút `Thử lại` khôi phục bảng; deep-link exact `QA-3`, refresh, malformed `orderId` và partial code không mở nhầm đơn. |
| **Operational Routes E2E** | `pnpm exec tsx tests/browser/operational-routes-isolated.mjs` | **PARTIAL PASS (3/3 bước trong phạm vi `/orders`, `/payments`, `/fulfillment` PASS; dừng ở bước `/customers`)** | Pass: `login and visit operational routes` (23 req); `payments filters refresh and empty state` — kiểm tra disabled `<select>` trên tab Đối soát, bật lại trên `Tất cả`, lọc `PAID`, search `missing`, refresh (15 req); `fulfillment filters search and pagination controls` — chuyển tab `Cần xử lý & Đối soát`, xác nhận disabled `<select>`, lọc `DELIVERED`, search `missing`, refresh (18 req). Dừng ở `customers search and wallet refresh` tại `operational-routes-isolated.mjs:43:59` do placeholder trang `/customers` nằm ngoài phạm vi 3 trang này. |

---

## 3. Đo lường SQL Query Count & Hot-Path Latency

Đo trực tiếp qua Pino structured instrumentation trong `apps/api/src/admin-operational-sync.test.ts` (PostgreSQL schema cách ly local, `HTTP 200`):

| Route API | `dbQueryCount` | `dbQueryTotalMs` | `durationMs` | Đánh giá |
| --- | --- | --- | --- | --- |
| `GET /admin/payments/summary` | 1 | 3.93 ms | 8.90 ms | Single-query aggregation, không N+1 |
| `GET /admin/payments/reconciliation` | 1 | 5.69 ms | 8.09 ms | Single-query + window `count(*) OVER()` |
| `GET /admin/payments` | 1–2 | 4.31–5.95 ms | 5.25–6.82 ms | Phân trang + count an toàn |
| `GET /admin/payments/:id` | 2 | 3.90–6.29 ms | 5.13–7.97 ms | Detail + event timeline |
| `GET /admin/fulfillment/metrics` | 1 | 2.96 ms | 3.59 ms | Single-query aggregation |
| `GET /admin/fulfillment/reconciliation` | 1 | 5.78–7.31 ms | 7.39–10.54 ms | Window count + lateral delivery error |
| `GET /admin/fulfillment/:id` | 3 | 9.71–26.14 ms | 11.27–42.85 ms | Detail + timeline + recovery notification |
| `GET /admin/orders` | 1 | 7.25–7.87 ms | 7.92–9.39 ms | Window count + join `customers`/`reconciliation_cases` |
| `GET /admin/orders/:id` | 2 | 7.35–10.83 ms | 8.70–12.57 ms | Detail + chronological timeline |
| `GET /admin/order-resolutions/:id` | 2 | 24.71 ms | 42.21 ms | Case/SLA + canonical `allowedActions` |

---

## 4. Checklist Đối chiếu Hành vi Nghiệp vụ 3 Màn hình

1. **Đơn hàng (`/orders`)**:
   - [x] Tìm kiếm theo mã đơn, tên sản phẩm, khách hàng, `payos_order_code`, Order/Customer UUID; debounce + `AbortController` + reset `page=1`.
   - [x] `<select>` lọc đủ 14 trạng thái `AdminOrderState` + `ALL` + `ATTENTION`, đồng bộ với quick filter pills và URL (`status=...`).
   - [x] Global attention badge lấy từ `GET /admin/orders?status=ATTENTION&limit=1`, không đếm lát cắt trang hiện tại.
   - [x] `OrderDetailDrawer` kết nối `Kiểm tra tồn kho` tới `getCatalogProduct(storeProductId)` (+ live `PRODUCT` sync cho Owner), không tự gán còn hàng khi `UNKNOWN`/`null`.
   - [x] Không còn nút thao tác vận hành trùng (`Thử giao lại`, `Đánh dấu cần xử lý`) trong `OrderDetailDrawer`; điều hướng sang `/fulfillment?order=...&orderId=...`.
   - [x] `<OrderResolutionDrawer />` mở được từ cả Tab 1 (`OrderDetailDrawer`) lẫn Tab 2 (`Đơn cần xử lý & Hoàn tiền`); quick retry dùng `executeFulfillmentAction` + xác nhận inline + P17 CAS `409`/evidence/SLA 24h nguyên vẹn.

2. **Thanh toán (`/payments`)**:
   - [x] `AdminShell` dùng `summary ? summary.reviewCount : undefined` (sửa lỗi `summary.reconciliationCount` luôn `undefined`).
   - [x] KPI `pendingCount`, `pendingAmountVnd`, `expiredCount`, `canceledCount`, `failedCount`, `reviewCount` đọc số liệu thật từ PostgreSQL (hỗ trợ `0` vs `null` phân biệt rõ).
   - [x] Hộp thư đối soát gồm cả `PAYMENT_REVIEW` và `FAILED` chưa đóng (`refund_state <> 'REFUNDED'` và không có `reconciliation_cases.status = 'RESOLVED'`).
   - [x] `payosPaymentLinkId`, `payosOrderCode`, `safeTransactionRef`, `signatureVerified`, `idempotentProcessed`, `paidAt` lấy đúng từ DB, không trả callback `token` hay giá trị giả `'Chưa cung cấp'`.
   - [x] URL sync (`tab`, `status`, `search`, `page`, `order`) và deep link đọc chéo sang `/orders`, `/fulfillment`.

3. **Vận hành đơn (`/fulfillment`)**:
   - [x] Có 2 tab `"Tất cả đơn vận hành"` và `"Cần xử lý & Đối soát"` dùng chung predicate `FULFILLMENT_ATTENTION_SQL` với `metrics().reviewCount`.
   - [x] Bộ lọc đủ 10 trạng thái `FulfillmentStatus`, URL sync, auto-open qua `?order=` / `?orderId=`.
   - [x] `DELIVERY_UNCERTAIN` hiển thị hướng dẫn kiểm tra trước (`DELIVERY_UNCERTAIN_VERIFY_FIRST`), khóa nút retry cả ở UI lẫn server (`409`).
   - [x] Tất cả thao tác ghi (`retry-delivery`, `manual-review`) đi qua `getFulfillmentActionAvailability` / `executeFulfillmentAction` kèm xác nhận inline và bảo vệ Owner-only (`403` phía server).

