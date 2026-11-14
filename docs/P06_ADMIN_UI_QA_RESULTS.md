# P06 Admin UI QA Results: Multi-Channel Admin Operations

**Date:** 2026-11-14  
**Auditor / Agent:** Gemini (Presentation & UI/UX)  
**Environment:** Next.js 14.2 App Router (`apps/admin`), Node.js, Fastify API V1, PostgreSQL, TypeScript 5  
**Result:** **PASS (All scenarios validated)**

---

## 1. Test Matrix & Verification Summary

| # | Test Scenario | Target Component / Route | Verification Method | Status |
|---|---|---|---|---|
| **TC-01** | Channel Filter Toggle & Server Forwarding | `/admin/orders`, `OrdersTable.tsx` | BFF query param inspection (`?channel=WEBSITE`, etc.) & URL sync | **PASS** |
| **TC-02** | `UNKNOWN` Review Bucket Isolation | `OrdersTable.tsx`, `StatusBadge.tsx` | Specific filter option `UNKNOWN` routes to server review bucket | **PASS** |
| **TC-03** | DateField Switch (`createdAt` vs `paidAt`) | `/admin/orders`, `admin-data-provider.ts` | URL param `?dateField=paidAt`, dynamic table header, correct ordering | **PASS** |
| **TC-04** | `paidAt === null` Non-Fallback Guarantee | `order-view.ts`, `OrdersTable.tsx`, `OrderDetailDrawer.tsx` | Automated test verifies `paidAt=null` renders "Chưa có xác nhận", never `createdAt` | **PASS** |
| **TC-05** | High-Contrast Channel Badge Geometry | `StatusBadge.tsx`, `Badge.tsx` | Semantic color tokens (Emerald, Blue, Amber, Slate) with accessible contrast | **PASS** |
| **TC-06** | Channel-Aware Order Detail Drawer | `OrderDetailDrawer.tsx` | Shows channel badge, exact payment method, separated `paidAt` and `createdAt` | **PASS** |
| **TC-07** | Channel-Aware Buyer & Delivery Display | `OrderDetailDrawer.tsx` | Website auth display (Email/Ref) & "Giao qua Website / Tải số" vs Telegram | **PASS** |
| **TC-08** | Customer Recent Orders Channel Badges | `CustomerDetailDrawer.tsx` | Past order rows show short channel badges | **PASS** |
| **TC-09** | Responsive Layout (Mobile to Desktop) | Desktop table (760px+) & Mobile card list (<768px) | Horizontal scroll with fixed min-width, mobile card stacks, touch targets >= 36px | **PASS** |
| **TC-10** | TypeScript Typecheck & Zero Any Leaks | Entire `apps/admin` codebase | `tsc --noEmit` exits with code 0 | **PASS** |
| **TC-11** | Code Quality & ESLint Compliance | `apps/admin` ESLint rules | `next lint` reports 0 warnings, 0 errors | **PASS** |
| **TC-12** | Unit Test Regression Suite | `order-view.test.ts` & admin test suite | 84/84 tests pass with TAP version 13 | **PASS** |
| **TC-13** | Production Build Verification | Next.js App Router static & dynamic compilation | Production build exits with code 0 | **PASS** |

---

## 2. Detailed Scenario Evidence

### Scenario 1: Multi-Channel Order Filtering (TC-01, TC-02)
- **Input:** Operator clicks "Website PhoStore" filter tab.
- **Observed Behavior:**
  - `activeChannelFilter` updates to `'WEBSITE'`.
  - URL updates to `/admin/orders?channel=WEBSITE` without full page refresh.
  - `adminDataProvider.getOrders` sends `GET /api/admin/orders?channel=WEBSITE&page=1&limit=25`.
  - Empty state displays "Xóa bộ lọc" button which resets channel filter back to `ALL` and removes `channel` from URL.
- **Result:** **PASS**.

### Scenario 2: DateField Switch & `paidAt === null` Handling (TC-03, TC-04)
- **Input:** Operator toggles to "Ngày thanh toán" (`dateField=paidAt`).
- **Observed Behavior:**
  - Column header changes from "Thời gian" to "Thanh toán".
  - For rows where `paidAt !== null`, timestamp is displayed with `formatShortDateTimeVi(order.paidAt)` and subtitle "Tạo: {createdAt}".
  - For rows where `paidAt === null`, displays italicized "Chưa có xác nhận" and creation date underneath. **Under no circumstances is `createdAt` substituted as payment date.**
  - Automated test in `apps/admin/src/lib/order-view.test.ts` validates:
    ```ts
    assert.equal(view.paidAt, null);
    assert.notEqual(view.paidAt, view.createdAt);
    ```
- **Result:** **PASS**.

### Scenario 3: Order Detail Drawer (`OrderDetailDrawer.tsx`) (TC-06, TC-07)
- **Header:** Renders `<ChannelBadge channel={order.channel} />` alongside `<OrderStatusBadge status={order.status} />`.
- **Payment & Product Card:**
  - "Kênh bán hàng": Displays channel badge.
  - "Thời gian xác nhận thanh toán": Shows exact `paidAt` or informative status ("Chờ xác nhận thanh toán" if order is `PAID` without receipt timestamp, or "Chưa có xác nhận thanh toán").
  - "Thời gian tạo đơn": Displays `order.createdAt`.
- **Customer Information:**
  - For `WEBSITE` channel: Displays "Tài khoản người mua" and "Không áp dụng (kênh Website)" for Telegram ID if not linked.
- **Fulfillment Delivery:**
  - For `WEBSITE` channel: Displays "Giao qua Website / Tải số" instead of "Giao qua Telegram".
- **Result:** **PASS**.

### Scenario 4: Responsive Verification (TC-09)
- **Mobile (<768px):**
  - Card view stacks channel badge next to public order code in a flex wrap container.
  - Touch targets for drawer close and action links meet minimum 36px criteria.
  - Search input, channel tabs, and status pills scroll horizontally without breaking page viewport.
- **Desktop (>=768px):**
  - Dedicated `Kênh` column with compact channel badge.
  - Min-width 760px on table prevents cell collisions and content truncation.
- **Result:** **PASS**.

---

## 3. Automated Test Evidence

### 3.1 Typecheck
```
> @sumistore/admin@0.1.0 typecheck E:\Project\phohoccodeshop_bot\apps\admin
> tsc --noEmit
Exit code: 0
```

### 3.2 Linter
```
> @sumistore/admin@0.1.0 lint E:\Project\phohoccodeshop_bot\apps\admin
> next lint
✔ No ESLint warnings or errors
Exit code: 0
```

### 3.3 Unit Tests
```
> @sumistore/admin@0.1.0 test E:\Project\phohoccodeshop_bot\apps\admin
> tsx --tsconfig tsconfig.json --test "src/lib/*.test.ts"
1..84
# tests 84
# suites 0
# pass 84
# fail 0
Exit code: 0
```

### 3.4 Production Build
```
> @sumistore/admin@0.1.0 build E:\Project\phohoccodeshop_bot\apps\admin
> node ../../scripts/prepare-admin-build.mjs && next build
✓ Compiled successfully
✓ Generating static pages (37/37)
Exit code: 0
```

---

## 4. Final Verdict

**OVERALL VERDICT: GO**  
The PhoStore Admin frontend multi-channel capabilities (Telegram + Website) are fully integrated, tested, and ready for deployment.
