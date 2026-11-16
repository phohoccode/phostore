# PhoStore Wallet P02: Audit Giao Diện Admin Wallet Hiện Tại (/admin/wallet)

**Dự án**: PhoStore Monorepo  
**Tác giả**: Gemini (Senior Product Designer / Frontend Architect)  
**Phạm vi**: Trang `/admin/wallet` và các component/hook/formatter thuộc Admin Card-Based UI  
**Ngày thực hiện**: 16/11/2026  
**Trạng thái**: DESIGN AUDIT ONLY (Không sửa code, không runtime mock, không deploy)  
**Tài liệu kỹ thuật đối chiếu từ Codex**:
- `docs/suppliers/WALLET_SUPPLIER_API_CONTRACT_AUDIT.md`
- `docs/suppliers/WALLET_DATA_FLOW_AND_ROOT_CAUSES.md`
- `docs/suppliers/WALLET_NORMALIZED_VIEW_MODEL_PROPOSAL.md`
- `docs/suppliers/WALLET_BACKEND_ACTION_PLAN.md`

---

## 1. Bối cảnh & Hiện trạng trên ảnh chụp màn hình (/admin/wallet)

Qua kiểm tra thực tế mã nguồn tại [wallet/page.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/wallet/page.tsx) kết hợp với ảnh chụp giao diện Quản trị Ví đối tác, trang hiện đang chia làm 2 phần dọc:

1. **Card SumiStore (Phía trên)**:
   - Header bên ngoài: Badge nguồn `SumiStore` + tiêu đề `Cổng cung ứng SumiStore` + nút `Kiểm tra số dư SumiStore`.
   - Card bên trong ([WalletBalanceCard.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/WalletBalanceCard.tsx)): Icon Ví tiền, tiêu đề `Số dư Ví Đối tác SumiStore`, badge `Khả dụng` (xanh lá), thời gian kiểm tra UTC+7, nút shortcut `Nạp thêm số dư` mở `https://sumistore.me`.
   - Khối số dư: Số dư hiển thị thực tế `83.774 ₫` (chữ lớn), ghi chú "Dùng để tự động thanh toán đơn mua sỉ khi khách đặt mua tài khoản số trên Bot.", cột ngưỡng cảnh báo `100.000 ₫`.
   - Banner cảnh báo: `Số dư ví thấp` (màu vàng nhạt), do $83.774 < 100.000\text{ ₫}$.
   - Footer thông tin: Giải thích ví SumiStore nạp trước, tiền payOS không tự động chuyển vào ví.

2. **Card CanBoSo (Phía dưới)**:
   - Header bên ngoài: Badge nguồn `CanBoSo` + tiêu đề `Cổng cung ứng CanBoSo (Buyer API 2.2.0)` + nút `Kiểm tra số dư CanBoSo`.
   - Card bên trong:
     - Dòng trạng thái: Nhãn `Số dư ví chính` đi kèm badge màu xanh lá **"Hoạt động"**.
     - Số dư chính: Hiển thị gạch ngang `—`.
     - Timestamp: "Cập nhật lần cuối: **Chưa có bản ghi**".
     - Nút shortcut: `Tài liệu CanBoSo API` mở `https://canboso.com/api/swagger/`.
     - Lưới 4 ô con (grid 4 cột): `Số dư VND` = `—`, `Số dư USD` = `—`, `Số dư USDT` = `—`, `Tỷ giá USD tham chiếu` = `—`.

---

## 2. Bảng phân tích chi tiết các vấn đề UI/UX (Issue Matrix)

| ID | Vấn đề quan sát | File & Dòng mã thực tế | Mức độ nghiêm trọng | Đối chiếu nguyên nhân gốc từ Codex | Phân loại |
|---|---|---|---|---|---|
| **ISSUE-01** | **Badge "Hoạt động" xanh lá xuất hiện cùng lúc với số dư `—` và "Chưa có bản ghi"** | [wallet/page.tsx:315-323](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/wallet/page.tsx#L315-L323) | **CRITICAL** (Gây hiểu nhầm nghiêm trọng cho quản trị viên) | `WALLET_DATA_FLOW_AND_ROOT_CAUSES.md` mục 34-39: Xảy ra lỗi **Envelope Collision** tại tầng AdminServerClient (`candidate.data`). Dữ liệu trả về trang là wallet object chứ không phải snapshot; `snapshot.is_stale` nhận giá trị `undefined` $\rightarrow$ nhánh `false` tự động render badge `Hoạt động` (success)! | Logic UI sai + Envelope Collision |
| **ISSUE-02** | **Số dư chính và toàn bộ các ô tiền tệ CanBoSo đều hiển thị `—`** | [wallet/page.tsx:325-329](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/wallet/page.tsx#L325-L329), [wallet/page.tsx:351-377](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/wallet/page.tsx#L351-L377) | **HIGH** | Trang đọc `canbosoSnapshot?.data?.money` nhưng do snapshot đã bị bóc mất lớp vỏ, trường `data` không tồn tại trên đối tượng nhận được $\rightarrow$ toàn bộ fallback về `—`. | Contract mismatch / DTO unwrap |
| **ISSUE-03** | **Cấu trúc Header bị lặp đôi (Dual Header Redundancy)** | [wallet/page.tsx:204-218](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/wallet/page.tsx#L204-L218), [WalletBalanceCard.tsx:42-81](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/WalletBalanceCard.tsx#L42-L81) | **MEDIUM** | Ở SumiStore, bên ngoài Card có một header flex (`SupplierBadge` + H3 + nút Kiểm tra số dư), bên trong Card lại có một header khác (Icon Wallet + H3 + StatusBadge + Timestamp + Nút nạp tiền). Gây loãng thông tin, chiếm diện tích dọc không cần thiết. | Bất đối xứng kiến trúc component |
| **ISSUE-04** | **Lệch nhịp thiết kế giữa 2 Card (Visual & Hierarchy Discrepancy)** | [WalletBalanceCard.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/WalletBalanceCard.tsx) vs [wallet/page.tsx:255-380](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/wallet/page.tsx#L255-L380) | **HIGH** | - SumiStore: Số dư dùng `text-3xl sm:text-4xl`, chia cột 2/3 (số dư) + 1/3 (ngưỡng), có icon minh họa, banner lỗi riêng, banner cảnh báo thấp riêng, disclaimer riêng.<br>- CanBoSo: Code inline trong trang, số dư dùng `text-2xl sm:text-3xl`, chia 4 cột bằng nhau, không có icon, không có cấu trúc tương đương. | Thiếu Design System thống nhất |
| **ISSUE-05** | **Tự tạo ô "Tỷ giá USD tham chiếu" và ép 4 cột tài sản cố định** | [wallet/page.tsx:352-376](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/wallet/page.tsx#L352-L376) | **MEDIUM** | `WALLET_SUPPLIER_API_CONTRACT_AUDIT.md` mục 23-31: CanBoSo schema chỉ có `money` (tiền tệ chính do đối tác khai báo). Các trường `balanceVnd`, `balanceUsd`, `usdtBalance`, `usdRate` là optional và chưa được xác minh trực tiếp trên tài khoản live. Việc cố định 4 ô con tạo ra 4 dấu gạch ngang rỗng tuếch nếu API không trả về. | No fabricated metrics vi phạm |
| **ISSUE-06** | **Copywriting thiên vị kênh Bot: "khi khách đặt mua tài khoản số trên Bot"** | [WalletBalanceCard.tsx:117](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/WalletBalanceCard.tsx#L117) | **LOW** | PhoStore hiện đã mở rộng bán hàng trên Website (`WEBSITE`) lẫn Telegram Bot (`TELEGRAM_QR`). Câu văn cũ gây hiểu lầm ví chỉ phục vụ Telegram Bot. | Copywriting cũ |
| **ISSUE-07** | **Đồng bộ hóa nhầm lẫn khái niệm: Dùng 100.000 ₫ ngưỡng SumiStore gán sang nhà cung cấp khác** | [WalletBalanceCard.tsx:35](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/WalletBalanceCard.tsx#L35) | **MEDIUM** | `WALLET_DATA_FLOW_AND_ROOT_CAUSES.md` mục 49: Ngưỡng 100.000 ₫ là policy nội bộ của SumiStore (được sinh từ `0004_catalog.sql`). CanBoSo không có policy này trong API. Không được áp đặt ngưỡng này sang CanBoSo khi chưa có cấu hình. | Sai lệch business rule |
| **ISSUE-08** | **Kiểm tra truthiness lỏng lẻo (`canbosoSnapshot?.data?.balanceVnd ? ... : '—'`)** | [wallet/page.tsx:356-375](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin/(protected)/wallet/page.tsx#L356-L375) | **MEDIUM** | Nếu số dư thực tế bằng `"0"`, trong JS chuỗi `"0"` là truthy, nhưng nếu sau này backend trả về số `0` hoặc adapter chuẩn hóa khác thì `0 ? ... : '—'` sẽ biến số dư thực thành `—`! Cần kiểm tra tường minh `!= null`. | Type safety / Zero-handling |

---

## 3. Điểm cần ghi nhận là `UNVERIFIED` (API-Dependent Items)

Theo chỉ dẫn an toàn và báo cáo Codex:
1. **Trạng thái tài khoản CanBoSo thực tế trên môi trường Live**: `NOT_LIVE_VERIFIED`. Chưa có bất kỳ lệnh gọi GET live nào được thực hiện ra máy chủ CanBoSo với key thật.
2. **Khả năng nạp tiền trực tuyến (Top-up URL) của CanBoSo**: `UNVERIFIED`. Không có bằng chứng endpoint hay portal nạp tiền của CanBoSo $\rightarrow$ Không được tự ý thêm nút "Nạp thêm số dư CanBoSo" giả mạo.
3. **Bản chất của `balanceVnd` và `usdRate`**: `UNVERIFIED`. Chưa xác minh được đối tác có luôn trả về tỷ giá hay chỉ trả khi ví ở chế độ USD. Tuyệt đối không tự nhân chia quy đổi tỷ giá trên giao diện.

---

## 4. Kết luận đợt Audit

Giao diện `/admin/wallet` hiện tại đang chịu 2 xung đột lớn:
1. **Xung đột tầng dữ liệu (Data Layer Conflict)**: Envelope collision làm hỏng dữ liệu hiển thị CanBoSo, dẫn tới nghịch lý "Badge Hoạt động + Số dư —".
2. **Xung đột tầng thiết kế (Design Layer Conflict)**: Hai nhà cung cấp bị phân mảnh thành 2 cấu trúc hoàn toàn khác nhau (SumiStore có card component riêng bọc lồng header, CanBoSo viết inline thiếu phân cấp).

**Giải pháp kiến trúc**: Cần chuẩn hóa toàn bộ trang `/admin/wallet` về **Phương án A (Hai supplier card đồng cấp)** thông qua một component thống nhất `SupplierWalletCard`, sử dụng ViewModel chuẩn hóa từ Codex (`SupplierWalletViewModel`) và áp dụng quy tắc Truthful UI nghiêm ngặt.
