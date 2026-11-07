# P15 Admin UI Audit: Supplier Stock Status & Paid-but-Undelivered Recovery

> **Version:** 1.0.0  
> **Date:** 2026-11-07  
> **Author:** Gemini (Frontend UI/UX Engineer)  
> **Scope:** `apps/admin/**`, Frontend Data Layer & Presentation  
> **Backend Contract Reference:** `docs/P15_ADMIN_STOCK_RECOVERY_CONTRACT.md`

---

## 1. Executive Summary & Goals

In P15, SumiStore Admin integrates backend supplier stock availability and paid-but-undelivered recovery mechanisms into a clean, actionable UI for the store Owner.

### Key Objectives
1. **Accurate Stock Transparency:** Provide clear insight into supplier inventory (`Còn hàng`, `Nguồn tạm hết hàng`, `Chưa xác minh`, `Đang cập nhật`) without technical clutter.
2. **Honest Ownership Separation:** Differentiate Owner selling intent (`Đang bán` / `Tắt bán`) from supplier availability (`effectiveSellable`). An item disabled by the Owner must never look auto-enabled.
3. **Paid-but-Undelivered Triage:** Clearly distinguish paid orders from delivered orders. Surface explicit, actionable reason codes (`Nguồn tạm hết`, `Chờ đối soát`, `Lỗi giao hàng`, `Chờ xử lý`).
4. **Idempotent Recovery Actions:** Enable safe Owner-only remediation (`manual-review`, `retry-delivery`) with mutation locks and strict payload constraints (`{}`), while strictly omitting dangerous actions like "Mua lại" or "Hoàn tiền" where idempotency contracts do not exist.
5. **UI Cleanup Integrity:** Adhere to P15 cleanup principles: no raw backend enums (e.g., `TRANSPORT_UNKNOWN`, `OUT_OF_STOCK`), no stack traces, no duplicate warning banners, and strictly honest representations (0 is 0; null is "Chưa xác minh").

---

## 2. Before vs. After Comparison

| Screen / Area | Before P15 | After P15 (Gemini FE Implementation) |
| :--- | :--- | :--- |
| **Product Table — Stock** | Generic text or unverified mock number; failed sync was indistinguishable from out of stock. | Dedicated `SupplierStockBadge` with distinct states: `Còn hàng`, `Nguồn tạm hết hàng`, `Chưa xác minh` (never called out-of-stock), and `Đang cập nhật`. Available count displayed honestly (0 is 0). |
| **Product Table — Selling Status** | Simple binary toggle (`isPublished`) that gave no indication when an item was enabled by Owner but unavailable from the supplier. | "Kinh doanh" column distinguishes: `Đang bán`, `Đang bán (Tạm ngừng do nguồn)` (when `isPublished=true` but `effectiveSellable=false`), `Tắt bán`, and `Chờ đặt giá`. |
| **Product Action — Stock Recheck** | Missing; required full catalog sync or page reload. | Per-product "Kiểm tra lại" button with in-flight mutation lock, spinning icon, and auto-refresh of table row upon completion. |
| **Orders Table & Filter** | No distinction between paid and delivered; paid-but-undelivered orders blended with normal pending orders. | Added `PAID` tab in filter tabs. Paid-but-undelivered orders display `PaidUndeliveredBadge` (`Đã thanh toán · Nguồn tạm hết`, `Chờ đối soát`, `Lỗi giao hàng`, `Chờ xử lý`). |
| **Order Detail Drawer** | Basic order summary with limited recovery context. | Displays `PaidUndeliveredBadge` in header, compact recovery callout with Vietnamese reason description, and Owner-only recovery buttons (`Kiểm tra tồn kho`, `Xem xử lý`, `Thử giao lại`, `Đánh dấu cần xử lý`). |
| **Fulfillment Detail Drawer** | Technical raw enums displayed directly to operator; recovery actions missing. | Displays humanized Vietnamese labels via `domainReasonLabel`, preserves secret redaction, and provides action buttons with double-click locking and error toasts. |
| **Dashboard Overview** | No centralized operational alert section. | Unified "Cần xử lý vận hành" card showing 3 critical counts (`Đã thanh toán · Chưa giao`, `Chờ đối soát`, `Nguồn tạm hết hàng`) linking directly to filtered views. Preserves 0 as valid count; null as `Chưa xác minh`. |

---

## 3. Detailed Component & Page Audit

### 3.1. Products Page (`apps/admin/src/app/products/page.tsx`) & `ProductPriceDrawer.tsx`
- **Stock Column ("Nguồn hàng"):**
  - Replaced ambiguous stock count with `SupplierStockBadge`.
  - When a manual stock check is underway, displays `UPDATING` ("Đang cập nhật").
  - Reflects `item.stockStatus` (`IN_STOCK`, `OUT_OF_STOCK`, `UNKNOWN`).
  - Hover tooltip indicates last sync time in Vietnamese ICT format (`DD/MM/YYYY HH:mm:ss`) and failure reason if present.
- **Selling Status ("Kinh doanh"):**
  - If Owner has `isPublished: false`: Displays `Tắt bán`.
  - If Owner has `isPublished: true` and `effectiveSellable: true`: Displays `Đang bán` (emerald badge).
  - If Owner has `isPublished: true` but `effectiveSellable: false`: Displays `Đang bán (Tạm ngừng do nguồn)` (amber badge). Prevents customer orders while honoring the Owner's intent to sell once stock returns.
  - If `salePriceVnd` is unconfigured: Displays `Chờ đặt giá`.
- **Manual Stock Check Action:**
  - Added button with refresh icon.
  - Interlocks: Clicking activates `checkingStockId` and adds product ID to `mutationLocks.current`. Disables button to prevent double-clicks.
  - Sends `POST /api/admin/catalog/sync-runs` with payload `{ kind: 'PRODUCT', productId }`.
  - On success, triggers toast "Đã gửi yêu cầu kiểm tra nguồn hàng" and refetches product list. On error, displays "Không thể kiểm tra nguồn hàng. Thử lại.".

### 3.2. Orders & Fulfillment (`OrdersTable.tsx`, `OrderDetailDrawer.tsx`, `FulfillmentDetailDrawer.tsx`)
- **Paid-but-Undelivered Classification (`getPaidUndeliveredReason`):**
  - Evaluates `order.paymentStatus === 'PAID'` and `order.status !== 'DELIVERED'`.
  - Classifies into 4 clear business sub-states:
    1. `Đã thanh toán · Nguồn tạm hết` (`PURCHASE_FAILED`, `OUT_OF_STOCK`, `INSUFFICIENT_QTY`)
    2. `Đã thanh toán · Chờ đối soát` (`RECONCILING`, `TRANSPORT_UNKNOWN`, `PRICE_CHANGED`, `MANUAL_REVIEW`, `AMOUNT_MISMATCH`)
    3. `Đã thanh toán · Lỗi giao hàng` (`DELIVERY_FAILED`, `DELIVERY_UNCERTAIN`, `BOT_BLOCKED`)
    4. `Đã thanh toán · Chờ xử lý` (Normal in-flight fulfillment)
- **Drawer Actions:**
  - **"Kiểm tra tồn kho"**: Navigates to `/products` with search pre-filled for the ordered item.
  - **"Xem xử lý"**: In Order drawer, navigates directly to `/fulfillment?status=RECONCILING` to view the technical pipeline.
  - **"Đánh dấu cần xử lý" (`manual-review`)**: Available when order needs attention or is reconciling. Calls `dataProvider.manualReviewFulfillment(orderId)`.
  - **"Thử giao lại" (`retry-delivery`)**: Visible ONLY when purchase succeeded (`PURCHASED`) and delivery failed (`DELIVERY_FAILED`). Calls `dataProvider.retryFulfillmentDelivery(orderId)`.
  - **Dangerous Actions Omitted:** No "Mua lại" (Re-purchase) or "Hoàn tiền" (Refund) buttons were added, strictly respecting backend safety and absence of idempotent endpoints in Codex p15 contract.

### 3.3. Dashboard Overview (`apps/admin/src/app/page.tsx`)
- Consolidated single operational card "Cần xử lý vận hành" below the balance & metrics row:
  - **Đã thanh toán · Chưa giao**: links to `/fulfillment?status=RECONCILING`.
  - **Chờ đối soát**: links to `/fulfillment?status=RECONCILING`.
  - **Nguồn tạm hết hàng**: links to `/products?status=OUT_OF_STOCK`.
- **Honesty Guarantees:**
  - Count `0` displays as `0 đơn` or `0 sản phẩm` with positive subtitle ("Tất cả đơn đã giao xong", "Tất cả nguồn đang sẵn hàng").
  - Count `null` displays as `Chưa xác minh` with subtitle ("Chưa xác minh dữ liệu vận hành", "Chưa xác minh tồn kho nguồn"). Unknown never masquerades as zero.

### 3.4. BFF & Data Layer (`route.ts` & `admin-data-provider.ts`)
- **BFF Endpoints:**
  - `POST /api/admin/fulfillment/:id/manual-review`
  - `POST /api/admin/fulfillment/:id/retry-delivery`
- **Security & Integrity:**
  - Mutation protection checks `Origin`, `x-csrf-token`, and server-side session cookie.
  - Strict `{}` request body verification: rejects any payload containing fields with `400 INVALID_BODY`.
  - UUID path segment verification: rejects path traversal or malformed IDs with `400 INVALID_FULFILLMENT_ID`.
  - Proxies directly to API origin (`process.env.ADMIN_API_ORIGIN`) with `Authorization: Bearer <session.accessToken>` and `x-request-id`.

---

## 4. UI Cleanup & Presentation Allowlist Compliance

In accordance with P15 UI guidelines:
- **No Raw Enums:** Technical reason codes are mapped through `domainReasonLabel` (`OUT_OF_STOCK` -> "Nguồn tạm hết hàng.", `TRANSPORT_UNKNOWN` -> "Chưa xác định kết quả kết nối. Cần đối soát kết quả mua.").
- **No Stack Traces:** Errors caught in try/catch blocks are converted through `friendlyError` or standard notification helpers.
- **No Technical Banners:** No intrusive dismissible banners cluttering the top of pages; operational counts are neatly housed in the Overview card.
- **Mobile Responsive:** All status badges, operational cards, and drawer action buttons collapse cleanly onto 390px viewports without horizontal overflowing.

