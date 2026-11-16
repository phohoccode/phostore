# PhoStore Admin Wallet UI — State Matrix & Behavioral Specification

> **Backend contract note (2026-11-16):** CanBoSo `snapshot.is_stale` is authoritative and becomes stale after 60 seconds. Do not use the older illustrative “< 5 phút” value as a runtime rule. Read the BFF/provider result as `{ data: { snapshot }, requestId }`, then consume `response.snapshot`. Retry metadata is available as `error.retryAfterSeconds` and `Retry-After`.

**Phiên bản:** 1.0.0 (Design Only Specification)  
**Ngày lập:** 16/11/2026  
**Tác giả:** Senior Product Designer / Frontend Architect (Gemini)  
**Tài liệu liên quan:**
- [WALLET_ADMIN_UI_AUDIT.md](file:///e:/Project/phohoccodeshop_bot/docs/suppliers/WALLET_ADMIN_UI_AUDIT.md)
- [WALLET_ADMIN_UI_DESIGN_PROPOSAL.md](file:///e:/Project/phohoccodeshop_bot/docs/suppliers/WALLET_ADMIN_UI_DESIGN_PROPOSAL.md)
- [WALLET_SUPPLIER_API_CONTRACT_AUDIT.md](file:///e:/Project/phohoccodeshop_bot/docs/suppliers/WALLET_SUPPLIER_API_CONTRACT_AUDIT.md)
- [WALLET_NORMALIZED_VIEW_MODEL_PROPOSAL.md](file:///e:/Project/phohoccodeshop_bot/docs/suppliers/WALLET_NORMALIZED_VIEW_MODEL_PROPOSAL.md)

---

## 1. Nguyên Tắc Trạng Thái Sự Thật (Truthful UI State Hierarchy)

Hệ thống quản trị PhoStore phân tách rõ ràng 3 khái niệm thường bị nhầm lẫn:
1. **Configured (Đã cấu hình):** Môi trường hệ thống có tồn tại thông tin xác thực (`api_key`, `endpoint`). Nếu chưa cấu hình, không thể kết nối hoặc làm mới.
2. **Connected (Đã kết nối):** Hệ thống đã thực hiện handshake/request gần nhất thành công tới máy chủ nhà cung cấp mà không bị từ chối xác thực (HTTP 401/403). *Không đồng nghĩa dữ liệu số dư đang Fresh.*
3. **Fresh (Dữ liệu tức thời):** Snapshot số dư được ghi nhận trong khoảng thời gian hợp lệ (ví dụ: `< 5 phút`), cache chưa hết hạn, sẵn sàng cho nghiệp vụ điều phối đơn hàng.

> [!CAUTION]
> Tuyệt đối **KHÔNG** hiển thị badge "Hoạt động" hoặc "Sẵn sàng" chỉ vì cấu hình có API Key. Badge trạng thái trên Card phản ánh tính xác thực và độ tươi mới của dữ liệu số dư (`data_freshness_status`), không phản ánh cấu hình tĩnh.

---

## 2. Bảng Phân Biệt Các Khái Niệm Hiển Thị Trọng Yếu

| Tình huống thực tế | Hiển thị Số dư | Badge trạng thái | Helper Copy / Banner | Ghi chú cấm kỵ |
| :--- | :--- | :--- | :--- | :--- |
| **Số dư thực bằng 0** | `0 ₫` hoặc `0,00 USD` | `Bình thường` (hoặc `Số dư bằng 0`) | "Số dư khả dụng hiện tại là 0. Cần nạp tiền trước khi điều phối đơn." | CẤM hiển thị gạch ngang `—` hoặc coi như lỗi |
| **Chưa từng lấy dữ liệu** | `Chưa cập nhật` | `Chưa đồng bộ` (Neutral) | "Chưa có snapshot số dư nào được ghi nhận. Bấm Làm mới để đồng bộ lần đầu." | CẤM hiển thị `0 ₫` |
| **Lỗi xác thực (401/403)** | Giữ giá trị cũ (nếu có) kèm `(Cũ)` hoặc `Lỗi xác thực` | `Lỗi xác thực` (Error) | "API Key không hợp lệ hoặc đã hết hạn. Kiểm tra biến môi trường hệ thống." | CẤM hiển thị badge `Hoạt động` |
| **Lỗi mạng / 503 / Timeout** | Giữ giá trị cũ (nếu có) kèm `(Cũ)` hoặc `Mất kết nối` | `Không khả dụng` (Warning) | "Không thể kết nối đến máy chủ nhà cung cấp lúc [hh:mm]. Đang giữ dữ liệu cũ." | CẤM xóa snapshot cũ nếu có sẵn |
| **Ngưỡng số dư thấp** | Hiển thị số dư thực tế | `Sắp hết số dư` (Warning) | Áp dụng riêng theo policy của từng nhà cung cấp (SumiStore < 100k; CanBoSo = N/A). | CẤM tự bịa ngưỡng 100k cho CanBoSo |

---

## 3. UI State Matrix Chi Tiết Cho Từng Nhà Cung Cấp

### 3.1. SumiStore Wallet UI State Matrix
*Đặc tính nhà cung cấp:* 1 loại tiền tệ duy nhất (VND nguyên số), có quy tắc cảnh báo số dư thấp khi `< 100.000 ₫`, có link nạp tiền portal SumiStore.

| State ID | Title & Context | Status Badge & Tone | Amount Display | Helper Copy & Banner | CTA State | Icon / Visual Accent | Last-Known Value | Accessible Announcement (`aria-live`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SUMI_NOT_CONFIGURED` | SumiStore | `Chưa cấu hình` <br>`neutral` | `Chưa thiết lập` | "Chưa cấu hình API Key SumiStore. Vui lòng kiểm tra biến môi trường." | Disabled | CircleSlash (Gray) | No (Ẩn số tiền) | "Ví SumiStore chưa được cấu hình thông tin xác thực." |
| `SUMI_NOT_FETCHED` | SumiStore | `Chưa đồng bộ` <br>`neutral` | `Chưa cập nhật` | "Chưa có snapshot số dư từ nhà cung cấp. Bấm làm mới để kiểm tra." | Enabled (Nút "Làm mới") | Clock (Slate) | No | "Ví SumiStore chưa có dữ liệu. Bấm làm mới để kiểm tra." |
| `SUMI_LOADING_INITIAL` | SumiStore | `Đang kiểm tra...` <br>`neutral` | Skeleton Pulse <br>`h-9 w-40 bg-slate-200` | "Đang kết nối đến hệ thống SumiStore..." | Disabled (Spinner quay) | Loader2 (Spin) | No | "Đang kiểm tra số dư ví SumiStore lần đầu, vui lòng đợi." |
| `SUMI_FRESH_POSITIVE` | SumiStore | `Hoạt động` <br>`success` | `150.000 ₫` | "Số dư đáp ứng ngưỡng vận hành (> 100.000 ₫). Cập nhật lúc [hh:mm:ss]." | Enabled | CheckCircle2 (Green) | Yes (Mới nhất) | "Số dư ví SumiStore hoạt động bình thường, 150.000 đồng." |
| `SUMI_FRESH_ZERO` | SumiStore | `Cần nạp tiền` <br>`error` | `0 ₫` | "Số dư bằng 0. Các đơn hàng tự động qua SumiStore sẽ tạm dừng." | Enabled + Nút "Nạp tiền" | AlertCircle (Red) | Yes (Số 0 thật) | "Cảnh báo: Số dư ví SumiStore hiện bằng 0 đồng, cần nạp tiền." |
| `SUMI_BELOW_THRESHOLD` | SumiStore | `Sắp hết số dư` <br>`warning` | `83.774 ₫` | "Số dư khả dụng thấp hơn ngưỡng cảnh báo (100.000 ₫). Cần nạp thêm tiền." | Enabled + Nút "Nạp tiền" | AlertTriangle (Amber) | Yes | "Cảnh báo: Số dư ví SumiStore thấp hơn ngưỡng, hiện còn 83.774 đồng." |
| `SUMI_STALE_CACHED` | SumiStore | `Dữ liệu cũ` <br>`warning` | `83.774 ₫` <br>*(Màu xám/mute)* | "Dữ liệu được lưu từ [15 phút trước]. Lần làm mới gần nhất không thành công." | Enabled | RefreshCw (Amber) | Yes (Hiển thị giá trị cũ) | "Dữ liệu ví SumiStore đã cũ, giá trị ghi nhận gần nhất là 83.774 đồng." |
| `SUMI_REFRESHING` | SumiStore | `Đang làm mới...` <br>`neutral` | `83.774 ₫` <br>*(Mờ 50% + spinner nhỏ)* | "Đang gửi yêu cầu kiểm tra số dư mới nhất..." | Disabled (Spinner quay) | Loader2 (Spin) | Yes (Giữ số cũ không giật) | "Đang cập nhật số dư mới cho ví SumiStore." |
| `SUMI_AUTH_ERROR` | SumiStore | `Lỗi xác thực` <br>`error` | Giữ số cũ hoặc `Lỗi kết nối` | Banner đỏ: "Xác thực thất bại (HTTP 401). API Key không hợp lệ hoặc đã bị khóa." | Enabled (Cho phép thử lại) | XCircle (Red) | Yes (nếu có, kèm nhãn Cũ) | "Lỗi xác thực ví SumiStore. Vui lòng kiểm tra lại cấu hình." |
| `SUMI_RATE_LIMITED` | SumiStore | `Giới hạn tần suất` <br>`warning` | Giữ số cũ | Banner vàng: "Quá nhiều yêu cầu (HTTP 429). Vui lòng thử lại sau [X] giây." | Disabled đếm lùi [X]s | Timer (Amber) | Yes | "Hệ thống bị giới hạn tần suất truy vấn ví SumiStore. Thử lại sau ít phút." |
| `SUMI_NETWORK_TIMEOUT` | SumiStore | `Mất kết nối` <br>`warning` | Giữ số cũ hoặc `Không phản hồi` | "Máy chủ SumiStore không phản hồi trong 8s. Giữ nguyên snapshot trước đó." | Enabled | WifiOff (Amber) | Yes (nếu có) | "Không thể kết nối đến máy chủ SumiStore lúc này." |
| `SUMI_PARTIAL_DATA` | SumiStore | `Dữ liệu không đầy đủ` <br>`warning` | `Chưa rõ định dạng` | "Phản hồi từ nhà cung cấp thiếu trường số dư VND. Liên hệ quản trị viên." | Enabled | HelpCircle (Slate) | No | "Dữ liệu phản hồi từ ví SumiStore không hợp lệ." |

---

### 3.2. CanBoSo Wallet UI State Matrix
*Đặc tính nhà cung cấp:* Hỗ trợ đa tài sản (VND, USD, USDT) theo OpenAPI 3.0, không có ngưỡng cảnh báo cứng (NOT_APPLICABLE / UNVERIFIED_POLICY), không tự suy diễn tỷ giá quy đổi chéo.

| State ID | Title & Context | Status Badge & Tone | Amount Display | Helper Copy & Banner | CTA State | Icon / Visual Accent | Last-Known Value | Accessible Announcement (`aria-live`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `CBS_NOT_CONFIGURED` | CanBoSo | `Chưa cấu hình` <br>`neutral` | `Chưa thiết lập` | "Chưa cấu hình API Key CanBoSo (`CANBOSO_API_KEY`)." | Disabled | CircleSlash (Gray) | No | "Ví CanBoSo chưa được cấu hình trên hệ thống." |
| `CBS_NOT_FETCHED` | CanBoSo | `Chưa đồng bộ` <br>`neutral` | `Chưa cập nhật` | "Chưa có snapshot số dư CanBoSo. Bấm làm mới để kiểm tra kết nối." | Enabled | Clock (Slate) | No | "Ví CanBoSo chưa có dữ liệu. Bấm làm mới để đồng bộ." |
| `CBS_LOADING_INITIAL` | CanBoSo | `Đang kiểm tra...` <br>`neutral` | Skeleton Pulse <br>`h-9 w-40 bg-slate-200` | "Đang truy vấn số dư từ Buyer API CanBoSo..." | Disabled (Spinner) | Loader2 (Spin) | No | "Đang kiểm tra số dư ví CanBoSo, vui lòng đợi." |
| `CBS_FRESH_POSITIVE` | CanBoSo | `Hoạt động` <br>`success` | `500.000 ₫` *(hoặc đồng tiền chính)* | Asset Grid: VND `500.000 ₫`, USD `20.00 $`, USDT `15.50`. Cập nhật lúc [hh:mm:ss]. | Enabled | CheckCircle2 (Green) | Yes | "Số dư ví CanBoSo hoạt động bình thường, số dư chính 500.000 đồng." |
| `CBS_FRESH_ZERO` | CanBoSo | `Số dư bằng 0` <br>`warning` | `0 ₫` | "Tất cả các ví tài sản tại CanBoSo đều có số dư 0. Cần nạp tiền trước khi mua hàng." | Enabled | AlertCircle (Amber) | Yes (Số 0 thật) | "Số dư khả dụng tại ví CanBoSo hiện bằng 0." |
| `CBS_THRESHOLD_POLICY` | CanBoSo | `Hoạt động` <br>`success` | Theo số dư thực tế | *Chính sách ngưỡng:* `Không áp dụng` (Chưa công bố chính thức từ CanBoSo). | Enabled | Info (Slate) | Yes | "Số dư CanBoSo hiển thị bình thường. Không áp dụng ngưỡng cảnh báo." |
| `CBS_STALE_CACHED` | CanBoSo | `Dữ liệu cũ` <br>`warning` | Giá trị cũ <br>*(Màu xám/mute)* | "Dữ liệu được lưu từ [20 phút trước]. Lần làm mới gần nhất không thành công." | Enabled | RefreshCw (Amber) | Yes (Hiển thị giá trị cũ) | "Dữ liệu ví CanBoSo đã cũ, hiển thị giá trị ghi nhận gần nhất." |
| `CBS_REFRESHING` | CanBoSo | `Đang làm mới...` <br>`neutral` | Giá trị cũ <br>*(Mờ 50% + spinner)* | "Đang đồng bộ số dư đa tài sản từ CanBoSo..." | Disabled (Spinner) | Loader2 (Spin) | Yes (Giữ snapshot cũ) | "Đang đồng bộ lại số dư ví CanBoSo." |
| `CBS_AUTH_ERROR` | CanBoSo | `Lỗi xác thực` <br>`error` | Giữ số cũ hoặc `Lỗi kết nối` | Banner đỏ: "Xác thực thất bại (HTTP 401). API Key CanBoSo không hợp lệ." | Enabled | XCircle (Red) | Yes (nếu có, kèm nhãn Cũ) | "Lỗi xác thực ví CanBoSo. Vui lòng kiểm tra lại khóa API." |
| `CBS_RATE_LIMITED` | CanBoSo | `Giới hạn tần suất` <br>`warning` | Giữ số cũ | Banner vàng: "Quá giới hạn tần suất gọi API CanBoSo. Thử lại sau [X] giây." | Disabled đếm lùi [X]s | Timer (Amber) | Yes | "API CanBoSo bị giới hạn tần suất. Vui lòng thử lại sau." |
| `CBS_NETWORK_TIMEOUT` | CanBoSo | `Mất kết nối` <br>`warning` | Giữ số cũ hoặc `Không phản hồi` | "Không thể kết nối đến `canboso.com` (quá thời gian chờ hoặc 503)." | Enabled | WifiOff (Amber) | Yes (nếu có) | "Không thể kết nối đến nhà cung cấp CanBoSo." |
| `CBS_PARTIAL_ASSETS` | CanBoSo | `Hoạt động (1 phần)` <br>`neutral` | Số dư chính | Hiển thị các asset có dữ liệu thực (ví dụ chỉ có VND); các asset không có trả về ẩn hoặc để "Không khả dụng". | Enabled | Check (Slate) | Yes | "Ví CanBoSo đã đồng bộ một số tài sản khả dụng." |

---

## 4. Đặc Tả Khác Biệt Giữa Hai Nhà Cung Cấp

```
┌─────────────────────────────────┬─────────────────────────────────┬─────────────────────────────────┐
│ Tiêu chí                        │ SumiStore                       │ CanBoSo                         │
├─────────────────────────────────┼─────────────────────────────────┼─────────────────────────────────┤
│ Đơn vị tiền tệ chính            │ Duy nhất VND (Integer)          │ VND / USD / USDT (theo payload) │
│ Breakdown tài sản               │ Không có                        │ Có (VND, USD, USDT nếu backend) │
│ Quy đổi tỷ giá                  │ Không có                        │ TUYỆT ĐỐI KHÔNG tự tính tỷ giá  │
│ Chính sách cảnh báo số dư thấp  │ Bắt buộc: Cảnh báo khi < 100k ₫ │ Không áp dụng (UNVERIFIED)      │
│ CTA nạp tiền                    │ Nút ngoài trỏ portal SumiStore  │ Không có URL (Chưa công bố)     │
│ Phạm vi kênh phục vụ            │ PhoStore (Website & Telegram)   │ PhoStore (Website & Telegram)   │
└─────────────────────────────────┴─────────────────────────────────┴─────────────────────────────────┘
```

---

## 5. Quy Tắc Chống Lỗi Giao Diện (Truthful Rendering Rules)

1. **Quy tắc dấu gạch ngang (`—`):**  
   - Tuyệt đối không dùng ký tự `—` thay cho toàn bộ các trạng thái lỗi.
   - Chỉ được dùng `—` trong các cell bảng phụ khi một trường cụ thể không được cung cấp (ví dụ tài khoản không mở ví USDT).
   - Số dư chính khi chưa có dữ liệu phải hiển thị text rõ nghĩa: `"Chưa cập nhật"` hoặc `"Chưa đồng bộ"`.

2. **Quy tắc bảo lưu dữ liệu cũ (Optimistic Stale Value):**  
   - Khi người dùng bấm "Làm mới" và API gặp lỗi (429, 503, Timeout), **KHÔNG** xóa số dư hiện có trên màn hình thành rỗng hoặc lỗi.
   - Giữ nguyên số dư cũ, làm mờ nhẹ (opacity 70%), chuyển badge sang `Dữ liệu cũ` (Tone Warning), và hiển thị banner thông báo lỗi kết nối bên dưới.

3. **Quy tắc an toàn bảo mật Admin:**  
   - Không in `api_key`, bearer token, hoặc một phần chuỗi khóa bí mật lên giao diện.
   - Không in raw error payload JSON hay stack trace lên banner cảnh báo. Banner chỉ hiển thị thông điệp tóm tắt thân thiện với quản trị viên kèm mã lỗi HTTP chuẩn.
