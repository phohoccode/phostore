# PhoStore Wallet P02: Đề Xuất Hệ Thống Thiết Kế Thống Nhất Cho Admin Wallet (DESIGN PROPOSAL)

**Dự án**: PhoStore Monorepo  
**Tác giả**: Gemini (Senior Product Designer / Frontend Architect)  
**Phạm vi**: Chỉ áp dụng cho phân hệ Quản trị (`/admin/wallet`), giữ nguyên Admin Card-Based UI. Không đụng đến Customer Strict Flat UI.  
**Ngày thực hiện**: 16/11/2026  
**Trạng thái**: DESIGN PROPOSAL ONLY (Không sửa code, không runtime mock, không deploy)

> **Backend handoff:** The backend contract is now implemented separately. CanBoSo data arrives at the UI as `response.snapshot` from the provider; `snapshot.data` uses decimal strings and can be `null`. UI implementation remains Gemini's responsibility. See `WALLET_BACKEND_IMPLEMENTATION_HANDOFF.md` for the authoritative field and error contract.

---

## 1. Phân tích & So sánh 3 phương án bố cục (Layout Architecture Options)

Để giải quyết tình trạng phân mảnh thị giác giữa SumiStore và CanBoSo, chúng tôi so sánh 3 phương án kiến trúc giao diện:

| Tiêu chí đánh giá | Phương án A: Hai Supplier Card Đồng Cấp (Recommended) | Phương án B: Wallet Overview + Supplier Detail | Phương án C: Tabs Per Supplier |
|---|---|---|---|
| **Mô tả cấu trúc** | Mỗi nhà cung cấp sở hữu một Card hoàn chỉnh, dùng chung một khung cấu trúc (Header, Primary Amount, Timestamp, Detail Section, Disclaimer/Portal Link). | Khối trên cùng tóm tắt trạng thái kết nối và số lượng nhà cung cấp; khối bên dưới là các section chi tiết. | Sử dụng thanh Tab (`SumiStore` \| `CanBoSo`) để chuyển đổi qua lại giữa các nhà cung cấp. |
| **Khả năng quét mắt (Scanability)** | ⭐⭐⭐⭐⭐ **Xuất sắc**: Quản trị viên nhìn thấy ngay số dư của cả 2 nhà cung cấp trong 1 màn hình duy nhất mà không cần thao tác click. | ⭐⭐⭐ **Khá**: Nhìn được tổng quát nhanh, nhưng khối trên dễ bị cám dỗ "cộng gộp tiền tệ" (vi phạm nguyên tắc tài chính khi có VND/USD/USDT). | ⭐⭐ **Kém**: Bị che khuất nhà cung cấp còn lại. Admin có thể bỏ lỡ cảnh báo cạn tiền của ví CanBoSo khi đang mở tab SumiStore. |
| **Mở rộng cho 3+ Suppliers (Scalability)** | ⭐⭐⭐⭐⭐ **Rất cao**: Dễ dàng dàn layout dạng Grid 2 cột trên màn hình rộng ($>1280\text{px}$) hoặc Stack dọc tự nhiên khi có thêm nhà cung cấp P03/P05. | ⭐⭐⭐⭐ **Tốt**: Phần overview cần điều chỉnh lại để hiển thị nhiều chip trạng thái hơn. | ⭐⭐⭐ **Trung bình**: Nhiều tab gây tràn thanh điều hướng trên thiết bị di động. |
| **Trải nghiệm Di động (Mobile 320–390px)** | ⭐⭐⭐⭐⭐ **Tối ưu**: Stack dọc tự nhiên 1 cột, mỗi card độc lập, cuộn mượt mà, không giấu dữ liệu. | ⭐⭐⭐ **Khá**: Section overview làm tốn diện tích màn hình trước khi xem được số dư chi tiết. | ⭐⭐⭐⭐ **Khá**: Tiết kiệm chiều dọc, nhưng phát sinh thao tác chuyển tab trên mobile. |
| **Xử lý Empty / Error States** | ⭐⭐⭐⭐⭐ **Độc lập tuyệt đối**: Một ví lỗi (như CanBoSo hết hạn token) hiển thị thông báo lỗi ngay trong card đó, ví SumiStore vẫn hoạt động bình thường, không gây layout shift. | ⭐⭐⭐ **Phức tạp**: Lỗi một ví ảnh hưởng đến trạng thái chung của khối Overview bên trên. | ⭐⭐⭐ **Trung bình**: Người dùng không biết tab bên cạnh đang bị lỗi nếu không có notification dot. |
| **Bảo trì & Tái sử dụng Component** | ⭐⭐⭐⭐⭐ **Cao nhất**: Một component duy nhất `SupplierWalletCard` nhận vào `SupplierWalletViewModel`, không sinh code trùng lặp. | ⭐⭐⭐ **Trung bình**: Cần 2 component riêng cho Overview và Detail. | ⭐⭐⭐ **Trung bình**: Cần quản lý state activeTab, URL query params sync. |
| **Độ xáo trộn UI cũ** | ⭐⭐⭐⭐⭐ **Tối thiểu**: Giữ nguyên triết lý Card-based hiện tại của Admin, chỉ chuẩn hóa nhịp độ, typography và header. | ⭐⭐ **Cao**: Thay đổi hoàn toàn cấu trúc trang hiện tại. | ⭐⭐⭐ **Trung bình**: Thay đổi luồng duyệt thông tin. |

### Lựa chọn tối ưu: **Phương án A — Hai Supplier Card Đồng Cấp (Unified Peer Cards)**
- **Lý do**: Trong vận hành thương mại điện tử đa nguồn hàng, việc **giám sát đồng thời số dư khả dụng** của tất cả các kho nguồn là yêu cầu sống còn. Admin không được phép bỏ lỡ cảnh báo cạn ví. Phương án A mang lại khả năng quét mắt nhanh nhất, tôn trọng tính độc lập về tiền tệ của từng đối tác, và xử lý lỗi cục bộ chuẩn xác nhất.

---

## 2. Đặc tả Wireframe chi tiết (Text Mockup)

### 2.1. Desktop Layout (Màn hình rộng $\ge 1024\text{px}$)
Trên desktop, trang sử dụng bố cục 2 Card đồng cấp xếp chồng dọc (Stacked) hoặc Grid 2 cột đối xứng tùy độ rộng viewport. Để đảm bảo không gian hiển thị cho các chi tiết cảnh báo và ghi chú nghiệp vụ, **bố cục Stack 1 cột với các card full-width chuẩn mực** là tối ưu nhất.

```text
+----------------------------------------------------------------------------------------------------+
|  [AdminShell Header: Ví Đối Tác / Breadcrumb / Admin User Profile]                                 |
+----------------------------------------------------------------------------------------------------+
|  PAGE HEADER:                                                                                      |
|  Ví Nhà Cung Cấp                                                                                   |
|  Theo dõi số dư tài khoản nạp trước và trạng thái kết nối tại các đối tác cung ứng số              |
+----------------------------------------------------------------------------------------------------+
|                                                                                                    |
|  CARD 1: SUMISTORE WALLET                                                                         |
|  +----------------------------------------------------------------------------------------------+  |
|  | [Badge: SumiStore]  Cổng cung ứng SumiStore               [StatusBadge: Khả dụng]  [⟳ Làm mới]|  |
|  +----------------------------------------------------------------------------------------------+  |
|  |  (Nếu có cảnh báo số dư thấp: Banner màu vàng nhạt)                                          |  |
|  |  ⚠ Số dư ví thấp: Số dư (83.774 ₫) đang dưới ngưỡng cảnh báo (100.000 ₫).                    |  |
|  +----------------------------------------------------------------------------------------------+  |
|  |  SỐ DƯ KHẢ DỤNG HIỆN TẠI                          |  NGƯỠNG CẢNH BÁO TỒN VÍ                   |  |
|  |  83.774 ₫                                         |  100.000 ₫                                |  |
|  |  Kiểm tra lần cuối: 16:30 16/11/2026 (UTC+7)      |  Hệ thống cảnh báo khi số dư xuống dưới   |  |
|  |                                                   |  mức quy định của chính sách shop.        |  |
|  +----------------------------------------------------------------------------------------------+  |
|  |  ⓘ Thông tin nghiệp vụ: Ví SumiStore là tài khoản nạp trước để mua tự động. Tiền khách trả   |  |
|  |    qua payOS không tự động nạp vào ví này.                 [Button: Mở cổng SumiStore ↗]     |  |
|  +----------------------------------------------------------------------------------------------+  |
|                                                                                                    |
|  CARD 2: CANBOSO WALLET                                                                            |
|  +----------------------------------------------------------------------------------------------+  |
|  | [Badge: CanBoSo]  Cổng cung ứng CanBoSo (Buyer API)       [StatusBadge: Chưa có dữ liệu] [⟳] |  |
|  +----------------------------------------------------------------------------------------------+  |
|  |  (Nếu chưa có dữ liệu / lỗi snapshot: Empty State / Error Banner trung thực)                 |  |
|  |  ⓘ Chưa có bản ghi số dư: Hệ thống chưa lấy được snapshot ví từ CanBoSo. Bấm Làm mới.        |  |
|  +----------------------------------------------------------------------------------------------+  |
|  |  SỐ DƯ VÍ CHÍNH (ĐỐI TÁC CÔNG BỐ)                 |  CHI TIẾT TÀI SẢN (KHI CÓ DỮ LIỆU THỰC)   |  |
|  |  — (hoặc 18.259259 USD khi đã kết nối thật)       |  - Số dư VND:  —                          |  |
|  |  Kiểm tra lần cuối: Chưa có bản ghi               |  - Số dư USD:  —                          |  |
|  |  Cập nhật nguồn:    Chưa có bản ghi               |  - Số dư USDT: —                          |  |
|  |                                                   |  (Không hiển thị tỷ giá tự chế)           |  |
|  +----------------------------------------------------------------------------------------------+  |
|  |  ⓘ Thông tin nghiệp vụ: Dữ liệu được đọc qua Buyer API 2.2.0 của CanBoSo.                     |  |
|  |    Số dư phụ thuộc vào phương thức nạp tiền của đối tác.    [Button: Tài liệu CanBoSo API ↗]  |  |
|  +----------------------------------------------------------------------------------------------+  |
+----------------------------------------------------------------------------------------------------+
```

### 2.2. Mobile Layout (Màn hình nhỏ 320px, 375px, 390px)
Trên mobile, các thành phần co giãn linh hoạt, số tiền không bị tràn (ellipsis hoặc auto wrap), các nút bấm đạt kích thước tối thiểu $44 \times 44\text{px}$.

```text
+-----------------------------------+
| ☰ PhoStore Admin             [👤] |
+-----------------------------------+
| Ví Nhà Cung Cấp                   |
| Quản lý số dư tài khoản nạp trước |
+-----------------------------------+
|                                   |
| [CARD 1: SUMISTORE]               |
| +-------------------------------+ |
| | [SumiStore] Cổng SumiStore    | |
| | [Status: Khả dụng]            | |
| | [Button: ⟳ Làm mới ví (44px)] | |
| +-------------------------------+ |
| | ⚠ Số dư ví thấp:              | |
| | 83.774 ₫ < ngưỡng 100.000 ₫    | |
| +-------------------------------+ |
| | SỐ DƯ KHẢ DỤNG:               | |
| | 83.774 ₫                      | |
| | Kiểm tra: 16:30 16/11/2026    | |
| +-------------------------------+ |
| | NGƯỠNG CẢNH BÁO:              | |
| | 100.000 ₫                     | |
| +-------------------------------+ |
| | [Button: Mở cổng SumiStore ↗] | |
| +-------------------------------+ |
|                                   |
| [CARD 2: CANBOSO]                 |
| +-------------------------------+ |
| | [CanBoSo] Cổng CanBoSo        | |
| | [Status: Chưa có dữ liệu]     | |
| | [Button: ⟳ Làm mới ví (44px)] | |
| +-------------------------------+ |
| | ⓘ Chưa có dữ liệu snapshot    | |
| | Nhấn nút làm mới để đồng bộ.  | |
| +-------------------------------+ |
| | SỐ DƯ CHÍNH:                  | |
| | —                             | |
| | Cập nhật: Chưa có bản ghi     | |
| +-------------------------------+ |
| | CHI TIẾT TÀI SẢN:             | |
| | VND:  —                       | |
| | USD:  —                       | |
| | USDT: —                       | |
| +-------------------------------+ |
| | [Button: Tài liệu CanBoSo ↗]  | |
| +-------------------------------+ |
+-----------------------------------+
```

---

## 3. Quy chuẩn Thiết kế & Design Tokens (Admin Card-Based Consistency)

Tuân thủ nghiêm ngặt hệ thống thiết kế hiện có của phân hệ Quản trị tại [AdminShell.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/AdminShell.tsx) và [StatusBadge.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/StatusBadge.tsx):

### 3.1. Hình khối & Khoảng trắng (Geometry & Spacing)
- **Container Card**: `rounded-2xl bg-white border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5`.
- **Inner Section Dividers**: Viền phân cách mảnh `border-slate-100` hoặc `border-slate-200/80`.
- **Card Spacing**: Khoảng cách giữa 2 Card chính: `space-y-6`.
- **Badge / Chip**: `rounded-full px-2.5 py-0.5 text-xs font-semibold`.
- **Touch Target**: Mọi nút bấm tương tác (Refresh, Link ngoài, Retry) đều có `min-h-[44px]` trên di động hoặc `h-9` trên desktop với padding chuẩn.

### 3.2. Thứ bậc Chữ & Typography Hierarchy
- **Page Title**: `text-2xl sm:text-3xl font-bold tracking-tight text-slate-900`.
- **Supplier Card Title**: `text-base font-bold text-slate-900`.
- **Section Eyebrow Label**: `text-[11px] font-semibold text-slate-400 uppercase tracking-wider block`.
- **Primary Balance Figure**: `text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums`.
  - Màu sắc: `text-slate-900` (bình thường), `text-amber-900` (khi dưới ngưỡng cảnh báo).
- **Secondary Figures (Breakdown & Threshold)**: `text-base sm:text-lg font-bold text-slate-800 tabular-nums`.
- **Timestamp & Helper Copy**: `text-xs text-slate-500` hoặc `text-[11px] text-slate-400`.

### 3.3. Bảng màu & Tông trạng thái (Color & Tone Tokens)

| Tông màu | Mục đích sử dụng | Class Tailwind Container | Class Tailwind Text/Dot |
|---|---|---|---|
| **Success (Xanh lá)** | Dữ liệu tươi mới (`FRESH`), kết nối tốt, số dư dồi dào | `bg-emerald-50 border-emerald-200` | `text-emerald-700` / `bg-emerald-500` |
| **Warning (Vàng hổ phách)** | Dữ liệu cũ (`STALE`), số dư dưới ngưỡng, giới hạn tần suất (429) | `bg-amber-50 border-amber-200` | `text-amber-800` / `bg-amber-500` |
| **Danger (Đỏ hồng)** | Lỗi xác thực (`AUTH_ERROR`), lỗi 500, lỗi kết nối mạng | `bg-rose-50 border-rose-200` | `text-rose-700` / `bg-rose-500` |
| **Neutral (Xám)** | Chưa lấy dữ liệu (`NOT_FETCHED`), chưa cấu hình (`NOT_CONFIGURED`) | `bg-slate-100 border-slate-200` | `text-slate-600` / `bg-slate-400` |
| **Brand / Info (Xanh dương)** | Huy hiệu SumiStore, thông tin tham chiếu | `bg-blue-50 border-blue-200` | `text-blue-700` / `bg-blue-500` |
| **Purple (Tím)** | Huy hiệu CanBoSo, trạng thái đối soát đối tác | `bg-purple-50 border-purple-200` | `text-purple-700` / `bg-purple-500` |

---

## 4. Kiến trúc Component đề xuất (Reusable Component Tree)

Tách biệt hoàn toàn giữa **Tầng trình bày (Presentation)** và **Tầng chính sách dữ liệu (Policy & Data Mapping)**:

```text
apps/admin/src/
├── types/
│   └── supplier-wallet-view-model.ts    <-- Khai báo Type theo đề xuất Codex (Section 1)
├── lib/
│   └── supplier-wallet-adapter.ts       <-- Hàm biến đổi DTO SumiStore & CanBoSo sang ViewModel
├── components/wallet/
│   ├── SupplierWalletCard.tsx           <-- Component thẻ chính dùng chung cho mọi supplier
│   ├── WalletCardHeader.tsx             <-- Header chuẩn: Badge + Title + StatusBadge + Nút Refresh
│   ├── WalletPrimaryAmount.tsx          <-- Số dư lớn + Currency + Timestamp kiểm tra
│   ├── WalletThresholdBlock.tsx         <-- Ngưỡng cảnh báo (chỉ render nếu supplier có threshold)
│   ├── WalletAssetBreakdown.tsx         <-- Lưới các tài sản phụ (VND/USD/USDT) hiển thị linh hoạt
│   ├── WalletStatusBanner.tsx           <-- Banner cảnh báo số dư thấp hoặc lỗi stale/rate-limited
│   └── WalletDisclaimerFooter.tsx       <-- Ghi chú tiền payOS/hướng dẫn + link portal đối tác
└── app/admin/(protected)/wallet/
    └── page.tsx                         <-- Trang chính: Nhẹ nhàng, chỉ giữ state & render 2 thẻ Card
```

### Phân định Props & Trách nhiệm Component:
1. `SupplierWalletCard`:
   - **Props**: `viewModel: SupplierWalletViewModel`, `onRefresh: () => Promise<void>`, `isRefreshing: boolean`.
   - **Trách nhiệm**: Bao bọc toàn bộ layout của 1 supplier; tự động quyết định render Banner lỗi nào, render Asset Breakdown nào dựa trên dữ liệu có thật trong `viewModel.assets` và `viewModel.capabilities`.
2. **Không truyền props lồng nhau quá 2 tầng (No Deep Prop Drilling)**.
3. **Không hardcode quy tắc tiền tệ bên trong UI**: SumiStore có threshold thì truyền `thresholds: [...]`, CanBoSo không có thì `thresholds: []` $\rightarrow$ UI tự ẩn khối ngưỡng mà không cần viết `if (supplierId === 'canboso')`.
