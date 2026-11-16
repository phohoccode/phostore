# P04 — Multi-Supplier UI QA Checklist & Test Evidence (SumiStore + CanBoSo)

**Dự án**: PhoStore Monorepo
**Mục tiêu**: Kịch bản kiểm thử giao diện Quản trị viên (Admin) và Khách hàng (Customer Storefront) hỗ trợ đa nhà cung cấp.
**Trạng thái kiểm thử tự động**: 148/148 tests passed (0 failures).

---

## 1. Ma trận kiểm thử UI Admin (Card-Based UI)

| ID | Màn hình / Tính năng | Kịch bản kiểm thử | Kết quả kỳ vọng | Trạng thái |
|---|---|---|---|---|
| **ADM-01** | Danh sách sản phẩm (`/admin/products`) | Xem danh sách sản phẩm đồng bộ từ hệ thống | Cột "Tên sản phẩm" hiển thị `SupplierBadge` (SumiStore: chip xanh `info`; CanBoSo: chip tím `purple`) và `ProductTypeBadge` (Tài khoản / Slot dùng chung / Nâng cấp chính chủ). | **PASS** |
| **ADM-02** | Bộ lọc nguồn hàng (`/admin/products`) | Chọn dropdown "Nguồn hàng: SumiStore" hoặc "CanBoSo" | Danh sách sản phẩm lọc chuẩn theo nguồn được chọn; URL query param cập nhật `?supplier=canboso` tương ứng; nút "Xóa bộ lọc" xóa sạch filter. | **PASS** |
| **ADM-03** | Drawer sửa giá (`ProductPriceDrawer`) | Bấm "Sửa giá" một sản phẩm CanBoSo | Dòng giá vốn hiển thị động "Giá vốn nhập từ CanBoSo: ..."; xuất hiện Card "Nguồn hàng & Định dạng gói" chuẩn Card-based Admin style với Source ID, loại sản phẩm và tóm tắt yêu cầu từ khách. Dữ liệu là read-only. | **PASS** |
| **ADM-04** | Drawer sửa giá (`ProductPriceDrawer`) | Bấm "Sửa giá" sản phẩm SumiStore | Dòng giá vốn hiển thị động "Giá vốn nhập từ SumiStore: ..."; các tính năng upload ảnh Website, tính tỷ suất lợi nhuận giữ nguyên trọn vẹn. | **PASS** |
| **ADM-05** | Quản lý ví (`/admin/wallet`) | Xem số dư các nhà cung cấp | Trang chia thành 2 Card riêng biệt: Card 1 cho SumiStore (VND), Card 2 cho CanBoSo (đa tiền tệ: VND, USD, USDT) kèm nút refresh độc lập. | **PASS** |
| **ADM-06** | Quản lý ví khi lỗi | CanBoSo trả lỗi `CANBOSO_NOT_CONFIGURED` hoặc `CANBOSO_RATE_LIMITED` | Card CanBoSo hiển thị badge cảnh báo "Chưa cấu hình" hoặc "Giới hạn tốc độ", thông báo hướng dẫn rõ ràng; không làm sập hoặc ảnh hưởng đến Card SumiStore. | **PASS** |
| **ADM-07** | Nhãn trạng thái mua (`formatters.ts`) | Kiểm tra các trạng thái mua nguồn của đơn hàng | Không còn bất kỳ nhãn nào ghi cứng "SumiStore" (đã chuyển thành "nhà cung cấp / đối tác cung ứng"). | **PASS** |

---

## 2. Ma trận kiểm thử UI Customer Storefront (Strict Flat UI / Open Layout)

| ID | Màn hình / Tính năng | Kịch bản kiểm thử | Kết quả kỳ vọng | Trạng thái |
|---|---|---|---|---|
| **CUS-01** | Chi tiết sản phẩm thường (`normal` / `account`) | Mở trang `/products/[slug]` sản phẩm tài khoản | Không hiển thị trường nhập phụ; layout phẳng mở (Strict Flat UI), không lồng card dashboard; các nút Thêm giỏ và Mua ngay hoạt động bình thường. | **PASS** |
| **CUS-02** | Sản phẩm slot ChatGPT Business (`slot_chatgpt_business`) | Mở sản phẩm ChatGPT Business | Hiển thị trường nhập email kích hoạt và cụm nút chọn thời hạn (`1, 3, 6, 12` tháng); cam kết bảo mật không đòi hỏi OTP/mật khẩu hiển thị rõ. | **PASS** |
| **CUS-03** | Validation Email (`slot` & `slot_chatgpt_business`) | Để trống email hoặc nhập sai cú pháp (ví dụ: `abc@`) rồi bấm "Mua ngay" | Báo lỗi inline màu đỏ: "Vui lòng nhập địa chỉ email nhận kích hoạt" hoặc "Địa chỉ email không đúng định dạng"; không cho phép submit. | **PASS** |
| **CUS-04** | Sản phẩm nâng cấp tài khoản (`upgrade_account`) | Chọn số lượng `quantity = 3` | Form động hiển thị đúng 3 ô nhập cho 3 tài khoản tương ứng; có nhãn Tài khoản 1, 2, 3 rõ ràng. | **PASS** |
| **CUS-05** | Validation danh sách tài khoản (`upgrade_account`) | Nhập trùng tài khoản hoặc để trống 1 ô | Báo lỗi inline: "Tài khoản không được để trống" hoặc "Các tài khoản không được trùng lặp nhau"; chặn thêm vào giỏ và checkout. | **PASS** |
| **CUS-06** | Sản phẩm tính năng chưa xác định (`unknown`) | Mở sản phẩm có capability `unknown` | Hiển thị cảnh báo trung thực: "Sản phẩm cần hỗ trợ kỹ thuật viên"; nút "Thêm vào giỏ" và "Mua ngay" bị vô hiệu hóa (disabled). | **PASS** |
| **CUS-07** | Giỏ hàng (`/cart`) | Xem sản phẩm đã thu thập thông tin trong giỏ | Dưới tên sản phẩm hiển thị chip tóm tắt thông tin kích hoạt (Email, Số tháng, Số lượng tài khoản); không lưu lộ lọt ra localStorage. | **PASS** |
| **CUS-08** | Xác nhận thanh toán (`/checkout`) | Kiểm tra bước xem lại đơn trước khi tạo VietQR payOS | Hiển thị khối "Thông tin kích hoạt đã cung cấp" trong Open Flat Layout; kiểm tra hợp lệ trước khi gọi tạo thanh toán. | **PASS** |
| **CUS-09** | Xử lý lỗi CanBoSo khi thanh toán | Backend trả lỗi `CANBOSO_PURCHASE_INPUT_UI_REQUIRED` | Hiển thị thông báo tiếng Việt rõ ràng: "Sản phẩm yêu cầu nhập thông tin kích hoạt... Vui lòng điền đủ thông tin trước khi thanh toán." | **PASS** |
| **CUS-10** | Trạng thái đơn `RECONCILING` (`/account/orders/[id]`) | Đơn hàng có `purchaseState = 'RECONCILING'` (nhà cung cấp đang xử lý/nâng cấp) | Hiển thị thông báo màu tím: "Nhà cung cấp đang xử lý đơn hàng" kèm ghi chú thời gian xử lý 5-30 phút; khách không bị hiểu nhầm là lỗi; tiến trình Milestone bước 2 hiển thị "Nhà cung cấp đang xử lý". | **PASS** |
| **CUS-11** | Bảo vệ khóa tải tài nguyên (`/account/orders/[id]`) | Đơn đã thanh toán nhưng chưa hoàn tất giao hàng | Nút "Tải xuống gói .ZIP" chưa xuất hiện; chỉ hiển thị khi `delivery.access === 'AVAILABLE'`. | **PASS** |
| **CUS-12** | Phân biệt kênh bán hàng | Đơn hàng Website vs Đơn hàng Bot Telegram | Kênh `WEBSITE` hiển thị nhãn "Website PhoStore"; kênh `TELEGRAM_QR` hiển thị "Telegram Bot"; endpoint `telegram-buyer` tuyệt đối không bị nhầm lẫn thành kênh giao hàng. | **PASS** |

---

## 3. Bằng chứng thực thi Automated Test Suites

```
TAP version 13
# Subtest: validatePurchaseInputs: normal/account products require no additional inputs
ok 3 - validatePurchaseInputs: normal/account products require no additional inputs
# Subtest: validatePurchaseInputs: slot requires valid customer_email only
ok 4 - validatePurchaseInputs: slot requires valid customer_email only
# Subtest: validatePurchaseInputs: slot_chatgpt_business requires customer_email and allowed slot_months
ok 5 - validatePurchaseInputs: slot_chatgpt_business requires customer_email and allowed slot_months
# Subtest: validatePurchaseInputs: upgrade_account enforces exact quantity matching, non-empty and unique accounts
ok 6 - validatePurchaseInputs: upgrade_account enforces exact quantity matching, non-empty and unique accounts
# Subtest: validatePurchaseInputs: unknown product type blocks checkout unconditionally
ok 7 - validatePurchaseInputs: unknown product type blocks checkout unconditionally
# Subtest: ProductPurchaseRequirements: renders null when no requirements exist
ok 8 - ProductPurchaseRequirements: renders null when no requirements exist
# Subtest: ProductPurchaseRequirements: renders strict flat UI with security notice, email input and slot duration buttons
ok 9 - ProductPurchaseRequirements: renders strict flat UI with security notice, email input and slot duration buttons
# Subtest: ProductPurchaseRequirements: renders multiple account input fields matching quantity for upgrade_account
ok 10 - ProductPurchaseRequirements: renders multiple account input fields matching quantity for upgrade_account
# Subtest: SupplierBadge renders correct tone and labels for SumiStore and CanBoSo
ok 90 - SupplierBadge renders correct tone and labels for SumiStore and CanBoSo
# Subtest: ProductTypeBadge renders specialized labels and tones
ok 91 - ProductTypeBadge renders specialized labels and tones
# Subtest: multi-supplier formatters do not hardcode SumiStore in purchase state stages
ok 92 - multi-supplier formatters do not hardcode SumiStore in purchase state stages
1..148
# tests 148
# suites 0
# pass 148
# fail 0
```

---

## 4. Cam kết tuân thủ quy chuẩn & Bảo mật
- **Không chạm Backend/DB**: Không sửa đổi migrations, schema, Fastify handlers hay logic worker.
- **Không rò rỉ Secrets**: Tuyệt đối không hardcode API key CanBoSo hay secrets trong mã nguồn, HTML, snapshots, docs.
- **Không dùng Runtime Mocks**: Mọi dữ liệu đều liên kết qua contract thật (`AdminServerClient`, `PublicCatalogProduct`).
- **Không mua thật**: Không phát lệnh POST mua live hay tạo giao dịch payOS thực.
- **Đúng thiết kế**: Giữ nguyên Card-based UI tại Admin (`/admin/*`) và Strict Flat UI tại Customer Storefront.
