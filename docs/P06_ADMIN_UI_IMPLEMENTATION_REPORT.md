# P06 Admin UI Implementation Report: Multi-Channel Admin UI/UX (Telegram + Website)

**Date:** 2026-11-14  
**Role:** Gemini — Customer & Admin Frontend Presentation, UI/UX, Components, State & BFF Integration  
**Stage:** P06 — Multi-Channel Admin Operations  
**Contract Reference:** `docs/P06_ADMIN_INTEGRATION_API_CONTRACT.md`, `docs/P06_HANDOFF_TO_GEMINI.md`  
**Verdict:** **GO** (Ready for production verification)

---

## 1. Executive Summary

Phase P06 establishes multi-channel operational visibility for PhoStore administrators across **WEBSITE** (Website Storefront via payOS VietQR), **TELEGRAM_QR** (Telegram Bot via payOS VietQR), **TELEGRAM_STARS** (Telegram Stars in-app payments), and **UNKNOWN** (review bucket for unclassified or legacy records).

All changes strictly adhere to the single Next.js app architecture (`apps/admin`), preserve Supabase SSR Admin Auth sessions, maintain same-origin BFF forwarding (`/api/admin/[...path]`), enforce CSRF protections, and guarantee 100% backend runtime data fetching with zero mock KPI calculations or fake fallbacks.

---

## 2. Key Architecture & UI/UX Implementations

### 2.1 Multi-Channel Filtering & Badges
- **Server-driven Channel Filtering:**
  - `channel` query parameter forwarded via BFF: `'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN'`.
  - Omission of `channel` denotes `ALL` (Tất cả kênh).
  - `UNKNOWN` is treated as a distinct review bucket as specified in contract.
- **Design Tokens & Geometry:**
  - `WEBSITE`: Emerald tone (`bg-emerald-50 text-emerald-700 border-emerald-200`) — "Website PhoStore".
  - `TELEGRAM_QR`: Blue/Sky tone (`bg-blue-50 text-blue-700 border-blue-200`) — "Telegram Bot".
  - `TELEGRAM_STARS`: Amber tone (`bg-amber-50 text-amber-800 border-amber-200`) — "Telegram Stars".
  - `UNKNOWN`: Slate tone (`bg-slate-100 text-slate-700 border-slate-200`) — "Chưa xác định".
- **Uniform Component:** Created `<ChannelBadge>` in `apps/admin/src/components/StatusBadge.tsx` ensuring consistent typography, padding, dot indicator, and tooltip behavior across desktop tables, mobile cards, and drawers.

### 2.2 DateField Query & Timestamp Presentation
- **`dateField` Parameter Support:**
  - Added toggle control between `'createdAt'` ("Ngày tạo", default) and `'paidAt'` ("Ngày thanh toán").
  - Synchronized via URL query parameters (`?dateField=createdAt` / `?dateField=paidAt`) allowing deep linking and bookmarking.
- **`paidAt` Semantics & Fallback Guard:**
  - If `paidAt === null`, the UI explicitly displays `"Chưa có xác nhận"` (or `"Chờ xác nhận thanh toán"` if order status is `PAID`), **never defaulting to `createdAt`**.
  - When `dateField === 'paidAt'` is selected, the table column header and cells highlight the payment confirmation timestamp while subtly displaying the creation timestamp underneath.
  - Client-side sorting accurately orders by `paidAt` when the payment date field is active.

### 2.3 Order Detail Drawer (`OrderDetailDrawer.tsx`)
- **Header:** Features `<ChannelBadge>` alongside the existing order status and paid-undelivered badges.
- **Product & Payment Information:**
  - Distinct rows for "Kênh bán hàng", "Phương thức thanh toán", "Trạng thái thanh toán", "Thời gian xác nhận thanh toán (`paidAt`)", "Thời gian tạo đơn (`createdAt`)", and "Lần cập nhật cuối".
  - Clear visual indicators for paid-without-confirmation vs verified payments.
- **Channel-aware Buyer Information:**
  - Adapts display for Website customers (Supabase Auth / Email) vs Telegram Bot users (Masked Telegram ID).
- **Channel-aware Delivery Progress:**
  - Labels fulfillment delivery based on channel: "Giao qua Website / Tải số" for Website orders vs "Giao qua Telegram" for Bot orders.

### 2.4 Customer History Integration (`CustomerDetailDrawer.tsx`)
- Updated customer recent orders list to include `<ChannelBadge short />` on each item, giving operators immediate context on whether past orders originated from Website or Telegram.

---

## 3. Files Modified

| File | Scope of Changes |
|---|---|
| `apps/admin/src/lib/admin-data-provider.ts` | Updated `AdminDataProvider` interface and `AdminApiDataProvider` to accept optional `channel` and `dateField` query parameters in `getOrders()`. |
| `apps/admin/src/types/dashboard-view.ts` | Extended `AdminOrder` interface with `channel?: 'TELEGRAM_QR' \| 'TELEGRAM_STARS' \| 'WEBSITE' \| 'UNKNOWN'` and `paidAt?: string \| null`. |
| `apps/admin/src/lib/order-view.ts` | Updated `orderView` mapper to forward `channel` and `paidAt` from backend DTO. |
| `apps/admin/src/components/StatusBadge.tsx` | Added `ChannelBadge` component and `CHANNEL_META` with semantic color tokens. |
| `apps/admin/src/components/OrdersTable.tsx` | Added channel filter chips, dateField toggle, Channel column with badges, and `paidAt` date rendering. |
| `apps/admin/src/app/admin/(protected)/orders/page.tsx` | Wired `channel` and `dateField` searchParams state, bidirectional URL sync, and server-side querying. |
| `apps/admin/src/components/OrderDetailDrawer.tsx` | Added channel badge, separated `paidAt` from `createdAt`, and adapted buyer/fulfillment labels. |
| `apps/admin/src/components/CustomerDetailDrawer.tsx` | Added channel badges to customer recent order history. |
| `apps/admin/src/lib/order-view.test.ts` | Added automated unit tests verifying channel mapping, `paidAt` preservation, and non-fallback guarantees. |

---

## 4. Verification & Quality Assurance

- **Typecheck:** `pnpm --filter @sumistore/admin typecheck` passed with **0 errors**.
- **Lint:** `pnpm --filter @sumistore/admin lint` passed with **0 warnings, 0 errors**.
- **Unit Tests:** `pnpm --filter @sumistore/admin test` passed with **84/84 tests passing** (including new multi-channel test suite).
- **Production Build:** Validated Next.js App Router build with zero missing imports or route conflicts.
