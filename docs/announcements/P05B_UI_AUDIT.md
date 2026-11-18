# PhoStore P05B UI & UX Audit: Admin & Customer Announcements System

**Author:** Senior Frontend Engineer / Product UI Designer  
**Scope:** Admin Announcement Management (`/admin/announcements`) + Customer Presentation (Announcement Bar, Notification Center, Announcement Modal, `/announcements`)  
**Repository Architecture:** Next.js App Router (shared between `/admin` and Customer Storefront), Fastify API V1, PostgreSQL, Admin BFF with HttpOnly session + CSRF.

---

## 1. System & Architecture Audit

### 1.1 Layout & Navigation Architecture

| Domain | Surface / Layout | Existing Patterns | Target Integration |
|---|---|---|---|
| **Admin** | `apps/admin/src/app/admin/(protected)/layout.tsx` + `AdminShell.tsx` | - Card-Based UI pattern<br>- Sticky Header (`AdminHeader`) with attention badges<br>- Responsive Sidebar (`AdminSidebar`) with drawer on mobile (`<1024px`)<br>- Unified `PageHeader`, `LoadingSkeleton`, `EmptyState`, `ErrorState`, `TablePagination`<br>- Drawers (`OrderDetailDrawer`, `CustomerDetailDrawer`) | Create `/admin/announcements` using `AdminShell`, `PageHeader`, table/card list, filter toolbar, creation/edit drawer, visual desktop/mobile preview, and confirmation dialogs. Add "Thông báo" link in `AdminSidebar`. |
| **Customer Storefront** | `apps/admin/src/app/layout.tsx` + `CustomerHeader.tsx` | - Strict Flat UI / Open Layout (white/slate, subtle borders, no nested card clutter)<br>- Sticky header (`sticky top-0 z-40`, backdrop-blur, h-16)<br>- Desktop nav: 4 primary tabs (`Trang chủ`, `Sản phẩm`, `Giỏ hàng`, `Đơn hàng`) + Account popover / Login button<br>- Mobile: Cart icon + Hamburger toggle with slide-down drawer (`z-40`, backdrop `z-30`) | - **Bar:** Integrated at the top of customer header (inside sticky container or immediately preceding it), collapsible on dismiss, zero layout shift.<br>- **Bell (Center):** Integrated in `CustomerHeader` for desktop (popover with unread count badge capped at `9+`) and mobile (header icon button + mobile drawer item).<br>- **Modal:** Standalone portal (`z-50`) with backdrop, focus trap, and strict route exclusion.<br>- **Public Page:** Dedicated `/announcements` page for guest/anonymous & logged-in visitors. |

### 1.2 Route & Overlay Stack Collision Analysis

Customer header operates at `z-40`, and mobile menu drawer operates at `z-40` with backdrop at `z-30`.  
Modals and critical popovers must sit at `z-50` with high-contrast neutral backdrops (`bg-slate-900/50 backdrop-blur-xs`).

#### Critical Route Exclusion Matrix (Announcement Modal)
To safeguard conversion and prevent interference with transactions and authentication, the Announcement Modal is strictly prohibited from automatically opening on the following routes:

| Route Pattern | Purpose | Action |
|---|---|---|
| `/checkout` | Order review and payment method selection | **SUPPRESSED** |
| `/checkout/*` | VietQR display, payment polling, countdown timer | **SUPPRESSED** |
| `/customer/orders/*` | Customer post-payment order code & fulfillment status | **SUPPRESSED** |
| `/login` | Customer login flow | **SUPPRESSED** |
| `/register` | Customer signup flow | **SUPPRESSED** |
| `/forgot-password`, `/reset-password` | Sensitive credential recovery | **SUPPRESSED** |
| `/auth/*` | OAuth/Supabase callbacks | **SUPPRESSED** |
| `/admin/*` | Admin back-office surfaces | **SUPPRESSED** |

*Note:* If an active MODAL announcement exists while the user is on an excluded route, the modal is not marked as seen and is deferred until the user visits a normal storefront route (e.g., `/`, `/products`, `/policies`).

---

## 2. Data Flow & API Contract Audit

### 2.1 Backend Contract (Implemented in P05A)
- **Public API:** `GET /public/announcements?placement=BAR|CENTER|MODAL&limit=25&cursor=...`
  - Anonymous, no cookies required.
  - Returns `items` (ordered by `priority DESC, published_at DESC, starts_at DESC, id DESC`), `nextCursor`, `serverTime`.
  - Only returns `PUBLISHED` rows within active time window (`starts_at <= now() AND (ends_at IS NULL OR ends_at > now())`).
- **Next.js Public Proxy:** `GET /api/announcements`
  - Proxies to Fastify `/public/announcements` with `cache-control: no-store`.
- **Admin BFF (Allowlisted):**
  - `GET /api/admin/announcements?page=1&limit=25&status=&kind=&placement=&search=`
  - `GET /api/admin/announcements/:id`
  - `POST /api/admin/announcements` (creates `DRAFT`)
  - `PATCH /api/admin/announcements/:id` (requires `{ revision }`; returns `409 ANNOUNCEMENT_CONFLICT` on stale revision)
  - `POST /api/admin/announcements/:id/publish` (transitions to `PUBLISHED`)
  - `POST /api/admin/announcements/:id/archive` (transitions to `ARCHIVED`)
  - Admin mutations strictly require same-origin and session-bound CSRF token.

### 2.2 Client-Side State & Storage Architecture
- **Single Source of Truth:** A single call to `GET /api/announcements?limit=50` provides data for Bar, Center, and Modal simultaneously.
- **Client Read/Dismissal Keys (localStorage):**
  - Bar dismissed: `announcement:dismissed:{id}:v{revision}`
  - Center read: `announcement:read:{id}:v{revision}`
  - Modal seen/dismissed: `announcement:modal:{id}:v{revision}`
- **Storage Resilience:**
  - Storage access is guarded with a try-catch memory fallback to avoid crashes in private browsing or when storage quota is exceeded.
  - Reads occur strictly after hydration (`useEffect`) to prevent Next.js SSR hydration mismatches.
- **Revalidation Policy:**
  - Auto-revalidates on window focus / tab visibility change.
  - Periodic polling every 90 seconds when the document is visible.
  - Backoff on error with deduplication via `AbortController`.

---

## 3. Component Reuse Plan

| Component | Source File | Usage in P05B |
|---|---|---|
| `AdminShell` | `apps/admin/src/components/AdminShell.tsx` | Master wrapper for `/admin/announcements` |
| `AdminSidebar` | `apps/admin/src/components/AdminSidebar.tsx` | Add navigation item for "Thông báo" (`/admin/announcements`) |
| `PageHeader` | `apps/admin/src/components/PageHeader.tsx` | Title, subtitle, badge count, and primary actions |
| `TablePagination` | `apps/admin/src/components/TablePagination.tsx` | Admin table pagination |
| `EmptyState` | `apps/admin/src/components/EmptyState.tsx` | Table and notification center empty states |
| `ErrorState` | `apps/admin/src/components/ErrorState.tsx` | Admin and customer error recovery displays |
| `useScrollLock` | `apps/admin/src/lib/scroll-lock.ts` | Modal and mobile drawer scroll locking |
| `useDebouncedValue` | `apps/admin/src/lib/use-debounced-value.ts` | Search input debounce in admin announcements list |
| `StatusBadge` | `apps/admin/src/components/StatusBadge.tsx` / `Badge.tsx` | Computed state & kind badges |

---

## 4. Wireframe & Visual Layout

### 4.1 Admin `/admin/announcements`
```
+------------------------------------------------------------------------------------+
| AdminHeader: Thông báo (Hệ thống thông báo khách hàng)         [User Avatar]       |
+------------------------------------------------------------------------------------+
| PageHeader: Quản lý thông báo | 3 thông báo đang hiển thị    [+ Tạo thông báo mới] |
+------------------------------------------------------------------------------------+
| [Search: Tìm theo tiêu đề...] [Loại: Tất cả v] [Vị trí: Tất cả v] [Trạng thái v]   |
+------------------------------------------------------------------------------------+
| Tiêu đề & Nội dung | Loại | Vị trí      | Ưu tiên | Hiệu lực        | Trạng thái | Thao tác |
|--------------------+------+-------------+---------+-----------------+------------+----------|
| [MAINTENANCE]      | BẢO  | [BAR][MODAL]| 100     | 18/11 - 19/11   | [ĐANG CHẠY]| [Sửa]    |
| Nâng cấp máy chủ   | TRÌ  |             |         |                 | (v2)       | [Ẩn]     |
| [PROMOTION] Giảm 10%| KHUYẾN| [BAR]       | 50      | 18/11 - 25/11   | [LÊN LỊCH] | [Sửa]    |
| mã PHO10           | MẠI  |             |         |                 | (v1)       | [Xuất bản]|
+------------------------------------------------------------------------------------+
| [<< Trang 1/1 >>]                                             Hiển thị 2 thông báo |
+------------------------------------------------------------------------------------+
```

### 4.2 Customer Storefront Header with Bar & Bell
```
+------------------------------------------------------------------------------------+
| [i] Bảo trì định kỳ vào 00:00 ngày 19/11. Chi tiết xem tại đây [Xem chi tiết]  [x] | <- Announcement Bar
+------------------------------------------------------------------------------------+
| [Logo] PhoStore    Trang chủ   Sản phẩm   Giỏ hàng   Đơn hàng    [Chuông (2)] [User]| <- CustomerHeader
+------------------------------------------------------------------------------------+
                                                                   | Popover          |
                                                                   | Thông báo    [v] |
                                                                   | [Tất cả] [Chưa xem]|
                                                                   |------------------|
                                                                   | * Nâng cấp hệ... |
                                                                   | * Ưu đãi cuối... |
                                                                   |------------------|
                                                                   | [Xem tất cả ->]  |
```

### 4.3 Customer Announcement Modal
```
+------------------------------------------------------------------+
| Backdrop (bg-slate-900/50 backdrop-blur-xs)                      |
|   +----------------------------------------------------------+   |
|   | [BẢO TRÌ HỆ THỐNG]                                   [X] |   |
|   | Thông báo lịch bảo trì cổng thanh toán VietQR            |   |
|   |----------------------------------------------------------|   |
|   | Hệ thống sẽ tiến hành bảo trì hạ tầng mạng vào lúc...    |   |
|   | Trong thời gian này, các giao dịch có thể bị chậm trễ.   |   |
|   |----------------------------------------------------------|   |
|   | [Xem chi tiết sản phẩm / CTA]               [Đã hiểu]    |   |
|   +----------------------------------------------------------+   |
+------------------------------------------------------------------+
```
