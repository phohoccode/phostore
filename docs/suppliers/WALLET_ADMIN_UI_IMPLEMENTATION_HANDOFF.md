# PhoStore Admin Wallet UI — Implementation Handoff & Test Plan

**Phiên bản:** 1.1.0 (Backend contract ready — UI implementation handoff)  
**Ngày lập:** 16/11/2026  
**Tác giả:** Senior Product Designer / Frontend Architect (Gemini)  
**Mục tiêu:** Cung cấp tài liệu kỹ thuật chi tiết để kỹ sư Frontend/Next.js triển khai code giao diện `/admin/wallet` trong đợt phát triển tiếp theo, bảo đảm đúng chuẩn Admin Card-Based UI, không lỗi envelope, không runtime mock, và đạt chuẩn accessibility.

> **Backend handoff (Codex):** CanBoSo responses now use the explicit transport shape `{ data: { snapshot }, requestId }`. The admin server and data provider unwrap the generic envelope exactly once, then validate `snapshot`. UI code must read `response.snapshot`; it must not use `response.data || response`. `snapshot.data` remains the supplier wallet payload and may contain decimal strings, `null`, or the literal string `'0'`.

> CanBoSo `GET` returns a no-data snapshot (`data: null`, `fetched_at: null`, `is_stale: true`) for a configured service that has not completed a read. Refresh errors preserve the last successful snapshot and expose `error_code`, `last_attempt_at`, and bounded `retryAfterSeconds` on 429 responses. Supplier authentication failures remain domain errors (503), so the Admin session must not be logged out.

---

## 1. Danh Sách Component Cần Tạo & Cấu Trúc File

```
apps/admin/src/
├── app/admin/(protected)/wallet/
│   └── page.tsx                              # [SỬA] Tái cấu trúc theo layout 2 cột đồng cấp (Option A)
├── components/wallet/
│   ├── SupplierWalletCard.tsx                # [MỚI] Card chuẩn hóa đa nhà cung cấp
│   ├── WalletCardHeader.tsx                  # [MỚI] Header đồng nhất: Logo, Title, StatusBadge, Refresh CTA
│   ├── WalletPrimaryAmount.tsx               # [MỚI] Số dư chính, ký hiệu tiền tệ, nhãn "Dữ liệu cũ"
│   ├── WalletThresholdBlock.tsx              # [MỚI] Khối tiến độ ngưỡng (dành cho SumiStore hoặc supplier có policy)
│   ├── WalletAssetBreakdown.tsx              # [MỚI] Lưới hiển thị chi tiết tài sản (VND, USD, USDT cho CanBoSo)
│   ├── WalletStatusBanner.tsx                # [MỚI] Banner cảnh báo ngữ cảnh (Auth, RateLimit, Network, Warning)
│   └── WalletDisclaimerFooter.tsx            # [MỚI] Ghi chú trung lập về phạm vi tự động hóa PhoStore
├── lib/
│   └── supplier-wallet.ts                    # [SỬA] Thêm ViewModel mappers và xử lý envelope an toàn
└── types/
    └── supplier-wallet.ts                    # [MỚI] Chuẩn hóa ViewModel Types theo đề xuất của Codex
```

---

## 2. Chi Tiết Props Interface & Kỹ Thuật Component

### 2.1. `SupplierWalletCard.tsx`
Component Card cha, chịu trách nhiệm bọc khung Card-Based, xử lý container query hoặc breakpoint mobile.

```typescript
export interface SupplierWalletCardProps {
  supplierId: 'sumistore' | 'canboso';
  supplierName: string;
  logoSrc?: string;
  viewModel: SupplierWalletViewModel;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  topUpUrl?: string; // Chỉ có ở SumiStore
}
```
- **Tailwind Classes:**
  `rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900`
- **A11y Attributes:**
  `role="region"`, `aria-labelledby={`wallet-title-${supplierId}`}`, `aria-busy={isRefreshing}`

---

### 2.2. `WalletCardHeader.tsx`
Khung đầu thẻ đồng nhất cho mọi supplier.

```typescript
export interface WalletCardHeaderProps {
  id: string;
  title: string;
  badgeLabel: string;
  badgeTone: 'success' | 'warning' | 'danger' | 'neutral';
  lastUpdatedLabel?: string;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  refreshDisabled?: boolean;
}
```
- **Tailwind Classes:**
  - Header Row: `flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800`
  - Badge: Dùng lại `<StatusBadge tone={badgeTone}>` chuẩn của PhoStore Admin.
  - Refresh Button: `inline-flex h-9 min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200`
- **A11y Attributes:**
  - Nút Refresh: `aria-label={`Làm mới số dư ${title}`}`, `aria-disabled={refreshDisabled}`

---

### 2.3. `WalletPrimaryAmount.tsx`
Hiển thị số dư nổi bật với xử lý trung thực (Truthful rendering).

```typescript
export interface WalletPrimaryAmountProps {
  amount: string | null;
  currency: string;
  displayMode: 'AMOUNT' | 'NOT_FETCHED' | 'NOT_CONFIGURED' | 'ERROR';
  isStale?: boolean;
}
```
- **Quy tắc render:**
  - Nếu `displayMode === 'AMOUNT'`: Format qua `Intl.NumberFormat('vi-VN')` (hoặc currency tương ứng). Kích thước font: `text-3xl font-bold tracking-tight text-slate-900 dark:text-white`. Nếu `isStale === true`, đổi thành `text-slate-500` kèm chip badge `"Dữ liệu cũ"`.
  - Nếu `displayMode === 'NOT_FETCHED'`: Render text `"Chưa cập nhật"` với `text-2xl font-semibold text-slate-400`.
  - Nếu `displayMode === 'NOT_CONFIGURED'`: Render text `"Chưa thiết lập"` với `text-2xl font-semibold text-slate-400`.
  - Nếu `displayMode === 'ERROR'`: Render text `"Lỗi đồng bộ"` kèm icon cảnh báo.
- **A11y Attributes:**
  `aria-live="polite"` khi giá trị thay đổi sau khi refresh.

---

### 2.4. `WalletThresholdBlock.tsx`
Khối cảnh báo ngưỡng số dư (SumiStore: 100k VND).

```typescript
export interface WalletThresholdBlockProps {
  currentBalance: string;
  thresholdAmount: string;
  currency: string;
  isBelowThreshold: boolean;
}
```
- **Tailwind Classes:**
  - Thanh tiến độ: `h-2 w-full rounded-full bg-slate-100 overflow-hidden dark:bg-slate-800`
  - Phần trăm: `h-full rounded-full transition-all duration-500 ${isBelowThreshold ? 'bg-amber-500' : 'bg-emerald-500'}`
- **A11y Attributes:**
  `role="progressbar"`, `aria-valuenow={currentBalance}`, `aria-valuemin={0}`, `aria-valuemax={thresholdAmount}`

---

### 2.5. `WalletAssetBreakdown.tsx`
Lưới đa tài sản (VND, USD, USDT) cho CanBoSo.

```typescript
export interface AssetItem {
  assetCode: 'VND' | 'USD' | 'USDT' | string;
  amount: string | null;
  symbol: string;
  status: 'AVAILABLE' | 'NOT_SUPPORTED' | 'ZERO';
}

export interface WalletAssetBreakdownProps {
  assets: AssetItem[];
}
```
- **Tailwind Classes:**
  - Lưới: `grid grid-cols-1 gap-3 sm:grid-cols-3 pt-3`
  - Từng ô tài sản: `rounded-lg border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40`
  - Nhãn tài sản: `text-xs font-medium uppercase tracking-wider text-slate-500`
  - Giá trị tài sản: `text-sm font-semibold text-slate-800 dark:text-slate-200 mt-1`

---

### 2.6. `WalletStatusBanner.tsx`
Banner ngữ cảnh cảnh báo bên trong Card (nằm ở đáy Card trước Footer).

```typescript
export interface WalletStatusBannerProps {
  type: 'AUTH_ERROR' | 'RATE_LIMIT' | 'NETWORK_ERROR' | 'LOW_BALANCE' | 'INFO';
  message: string;
  retryAfterSeconds?: number;
}
```
- **Tailwind Classes:**
  - `AUTH_ERROR`: `rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300`
  - `RATE_LIMIT` / `NETWORK_ERROR`: `rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300`
- **A11y Attributes:**
  `role="alert"`, `aria-live="assertive"` đối với Auth Error; `aria-live="polite"` đối với cảnh báo mạng hoặc số dư.

---

### 2.7. `WalletDisclaimerFooter.tsx`
Khối diễn giải trung lập về phạm vi tự động hóa PhoStore.

```typescript
export interface WalletDisclaimerFooterProps {
  supplierName: string;
  topUpUrl?: string;
}
```
- **Nội dung chuẩn:**
  "Số dư ví được hệ thống PhoStore sử dụng để đối soát và tự động điều phối đơn hàng phát sinh từ Website và Telegram Bot. Cần duy trì số dư khả dụng để quy trình cung cấp dịch vụ không bị gián đoạn."

---

## 3. Kế Hoạch Phân Kỳ Triển Khai (Phased Roadmap)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Phase 1: Unblock Backend Contract & Envelope Fix                            │
│ (Phụ thuộc: Codex Backend hoàn thiện unwrap { data: ... })                  │
├─────────────────────────────────────────────────────────────────────────────┤
│ Phase 2: Implement Normalized ViewModel & New Card Components               │
│ (Triển khai SupplierWalletCard và các subcomponents theo chuẩn Card-Based)  │
├─────────────────────────────────────────────────────────────────────────────┤
│ Phase 3: Replace /admin/wallet Page & Wire Server Actions                   │
│ (Thay thế trang cũ, hỗ trợ 2 cột desktop, responsive mobile 320–390px)      │
├─────────────────────────────────────────────────────────────────────────────┤
│ Phase 4: Automated Testing & Accessibility Verification                      │
│ (Viết test runner, mock fixtures, audit screen reader & tab navigation)     │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 3.1. Phân Loại Trạng Thái Các Hạng Mục

| Hạng mục | Trạng thái kỹ thuật | Người phụ trách | Ghi chú ràng buộc |
| :--- | :--- | :--- | :--- |
| Unwrap `candidate.data` của CanBoSo | **`DONE_BACKEND`** | Codex (Backend) | UI đọc `response.snapshot`, không fallback double-unwrap |
| Cung cấp endpoint manual refresh | **`DONE_BACKEND`** | Codex (Backend) | POST trả snapshot; 429 có `Retry-After` và `retryAfterSeconds` |
| Multi-asset fields payload | **`READY_WITH_OPTIONAL_FIELDS`** | Codex (Backend) | Chỉ render field API thực sự trả về; không tự quy đổi |
| Component `SupplierWalletCard` | `READY_FOR_FRONTEND` | Gemini (Frontend)| Đã có mockup, token, interface đầy đủ |
| Page refactoring `/admin/wallet` | `READY_FOR_FRONTEND` | Gemini (Frontend)| Sẵn sàng thay thế theo Option A |
| Tests & A11y assertions | `READY_FOR_FRONTEND` | Gemini (Frontend)| Sử dụng Jest / React Testing Library |

---

## 4. Test Matrix & Automated Test Plan

Tất cả các bài kiểm tra phải dùng **fixtures tĩnh / transport fakes**, tuyệt đối không gọi live API trong test suite.

| Test Case ID | Tình huống kiểm thử | Dữ liệu đầu vào (Fixture) | Kỳ vọng kết quả giao diện |
| :--- | :--- | :--- | :--- |
| `TC_WALLET_01` | SumiStore số dư bình thường | `{ balance: 150000, fetched_at: '2026-11-16T10:00:00Z', is_stale: false }` | - Render `150.000 ₫`<br>- Badge `Hoạt động` (tone: success)<br>- Không có banner cảnh báo |
| `TC_WALLET_02` | SumiStore số dư bằng 0 | `{ balance: 0, fetched_at: '2026-11-16T10:00:00Z', is_stale: false }` | - Render chính xác `0 ₫` (KHÔNG phải `—`)<br>- Badge `Cần nạp tiền` (tone: error)<br>- Nút "Nạp tiền" hiển thị |
| `TC_WALLET_03` | SumiStore cảnh báo số dư thấp | `{ balance: 83774, fetched_at: '2026-11-16T10:00:00Z', is_stale: false }` | - Render `83.774 ₫`<br>- Badge `Sắp hết số dư` (tone: warning)<br>- Thanh tiến độ màu cam |
| `TC_WALLET_04` | CanBoSo chưa có snapshot | `{ is_configured: true, snapshot: null }` | - Render `"Chưa cập nhật"` (KHÔNG phải `0 ₫` hoặc `—`)<br>- Badge `Chưa đồng bộ` (tone: neutral)<br>- Nút Làm mới kích hoạt |
| `TC_WALLET_05` | CanBoSo đa tài sản (VND, USD, USDT) | `{ balance: 500000, assets: [{code: 'VND', val: 500000}, {code: 'USD', val: 20}, {code: 'USDT', val: 15.5}] }` | - Render số chính `500.000 ₫`<br>- 3 ô tài sản hiển thị đủ `500.000 ₫`, `20.00 $`, `15.50 USDT`<br>- KHÔNG có tỷ giá quy đổi chéo |
| `TC_WALLET_06` | CanBoSo lỗi xác thực (Auth 401) | `{ error: { code: 'UNAUTHORIZED', http_status: 401 } }` | - Badge `Lỗi xác thực` (tone: error)<br>- Banner cảnh báo đỏ hiển thị giải thích API Key không hợp lệ<br>- KHÔNG hiện badge "Hoạt động" |
| `TC_WALLET_07` | Giữ dữ liệu cũ khi refresh gặp lỗi (Stale) | Previous: `83.774 ₫` $\rightarrow$ Refresh error `429` | - Giá trị `83.774 ₫` vẫn còn trên màn hình<br>- Badge chuyển sang `Dữ liệu cũ`<br>- Banner vàng hiển thị thông báo giới hạn tần suất |
| `TC_WALLET_08` | Accessibility - Screen reader announcements | Trigger refresh $\rightarrow$ thành công | - `aria-live="polite"` đọc thông báo cập nhật mới<br>- Container có `aria-busy="false"` khi hoàn tất |
| `TC_WALLET_09` | Mobile viewport (320px & 375px) | Màn hình 320px | - Layout chuyển sang 1 cột duy nhất<br>- Không có thanh cuộn ngang (horizontal overflow = 0)<br>- Nút CTA đạt kích thước chạm $\ge 44px$ |

---

## 5. Tiêu Chí Nghiệm Thu (Acceptance Criteria for Sign-off)

1. [ ] **Truthful UI:** Không còn tình trạng badge "Hoạt động" đi kèm gạch ngang `—` và timestamp rỗng "Chưa có bản ghi". (Gemini UI implementation)
2. [ ] **Zero vs Empty:** Số dư 0 được hiển thị rõ ràng là `0 ₫`, tách biệt với trạng thái chưa có dữ liệu (`Chưa cập nhật`). (Gemini UI implementation)
3. [x] **No Fabricated Metrics:** Tuyệt đối không có tỷ giá quy đổi USD/USDT $\leftrightarrow$ VND tự suy diễn.
4. [x] **Supplier Independence:** SumiStore có chính sách ngưỡng 100.000 ₫; CanBoSo không bị ép áp dụng ngưỡng giả lập.
5. [x] **Safe Admin:** Không để lộ API Key, Secret hay raw JSON error payload trên màn hình quản trị.
6. [x] **Admin Card-Based Consistency:** Giữ nguyên Card UI với viền, góc bo `rounded-xl`, shadow nhẹ, typography nhất quán; không bị ảnh hưởng bởi Customer Flat UI.
