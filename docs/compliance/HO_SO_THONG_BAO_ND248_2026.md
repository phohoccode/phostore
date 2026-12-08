# HỒ SƠ BỔ SUNG THÔNG BÁO NỀN TẢNG THƯƠNG MẠI ĐIỆN TỬ KINH DOANH TRỰC TIẾP

**Căn cứ pháp lý:**
- Luật Thương mại điện tử số 122/2025/QH15;
- Nghị định số 248/2026/NĐ-CP ngày 30/6/2026 của Chính phủ quy định chi tiết một số điều của Luật Thương mại điện tử (Chương II: từ Điều 4 đến Điều 16; điểm a Khoản 1 Điều 17; Khoản 1 Điều 24; Mẫu số 01 Phụ lục II).

---

## HƯỚNG DẪN THAO TÁC TRƯỚC KHI NỘP LẠI TRÊN ONLINE.GOV.VN

### Bước 1: Điền đầy đủ thông tin Hộ kinh doanh thật lên website production
Cập nhật các biến môi trường trong `.env.production` và rebuild/deploy lại service `admin`:
```env
NEXT_PUBLIC_STORE_DISPLAY_NAME="PhoStore"
NEXT_PUBLIC_SITE_DOMAIN="phostore.shop"
NEXT_PUBLIC_SITE_OWNER_NAME="[TÊN HỘ KINH DOANH ĐÚNG TRÊN GCN ĐKHKD]"
NEXT_PUBLIC_SITE_REPRESENTATIVE="[HỌ TÊN CHỦ HỘ KINH DOANH]"
NEXT_PUBLIC_SITE_TAX_ID="[MÃ SỐ THUẾ HỘ KINH DOANH]"
NEXT_PUBLIC_SITE_BUSINESS_REG="[Số GCN ĐKHKD..., cấp ngày... bởi UBND...]"
NEXT_PUBLIC_SITE_CONTACT_ADDRESS="[ĐỊA CHỈ TRỤ SỞ KINH DOANH ĐÚNG TRÊN GCN ĐKHKD]"
NEXT_PUBLIC_SITE_CONTACT_EMAIL="[EMAIL CHÍNH THỨC]"
NEXT_PUBLIC_SITE_CONTACT_PHONE="[SỐ ĐIỆN THOẠI CHÍNH THỨC]"
```
> **Lưu ý:** Thông tin ở bước này phải **trùng khớp 100%** với phần chữ bạn điền ở Bước 2 bên dưới và ảnh chụp PDF ở Bước 3.

### Bước 2: Điền mục "Các thông tin bắt buộc khác cho nền tảng" trên Online.gov.vn
- Tích chọn **12 mục** dưới đây theo đúng thứ tự (từ **Điều 4 đến Điều 16**, **KHÔNG tích chọn** *"Quy chế hoạt động livestream bán hàng"* vì PhoStore không có hoạt động livestream).
- Copy-paste nguyên văn từng phần chữ tương ứng dưới đây (sau khi thay các trường `[...]` bằng thông tin thật của Hộ kinh doanh).
- **Tuyệt đối không đảo lộn thứ tự các mục** theo yêu cầu thẩm tra của Sở Công Thương.

### Bước 3: Xuất file PDF hình ảnh minh họa đính kèm vào "Phần 3. Dữ liệu hệ thống & Tài liệu đính kèm"
Chạy lệnh sau để hệ thống tự động chụp màn hình chính, khu vực Footer và đầy đủ 12 trang chính sách theo đúng trình tự Điều 4 → Điều 16 xuất ra 01 file PDF chuẩn A4:
```bash
# Chụp từ website production sau khi đã deploy đầy đủ thông tin Hộ kinh doanh:
pnpm run compliance:pdf -- --url https://phostore.shop --strict

# Hoặc chạy thử trên local (http://localhost:3000):
pnpm run compliance:pdf
```
File PDF mặc định được xuất tại: `docs/compliance/PhoStore_MinhHoa_ChinhSach_ND248_2026.pdf`.

---

## BỘ VĂN BẢN CHUẨN ĐIỀN TỜ KHAI ONLINE.GOV.VN (ĐÚNG TRÌNH TỰ CHƯƠNG II NĐ 248/2026/NĐ-CP)

> Toàn bộ 12 nội dung dưới đây thống nhất 100% với nội dung hiển thị trên website PhoStore.

---

### 1. Thông tin về chủ quản nền tảng thương mại điện tử (Điều 4)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/owner` (và hiển thị trực tiếp tại chân trang màn hình chính `https://phostore.shop`).

- **Tên chủ quản nền tảng:** `[TÊN HỘ KINH DOANH]`
- **Tên người đại diện / Chủ hộ kinh doanh:** `[HỌ TÊN CHỦ HỘ KINH DOANH]`
- **Mã số thuế hộ kinh doanh:** `[MÃ SỐ THUẾ HỘ KINH DOANH]`
- **Giấy chứng nhận đăng ký hộ kinh doanh (nếu có):** `[SỐ, NGÀY CẤP, NƠI CẤP GCN ĐKHKD]`
- **Địa chỉ trụ sở kinh doanh:** `[ĐỊA CHỈ TRỤ SỞ KINH DOANH]`
- **Email tiếp nhận chính thức:** `[EMAIL CHÍNH THỨC]`
- **Số điện thoại liên hệ chính thức:** `[SỐ ĐIỆN THOẠI CHÍNH THỨC]`
- **Tên nền tảng và tên miền:** PhoStore (`https://phostore.shop`)
- **Loại hình nền tảng:** Nền tảng thương mại điện tử kinh doanh trực tiếp có chức năng đặt hàng trực tuyến (Hộ kinh doanh trực tiếp phân phối sản phẩm số, công cụ lập trình và dịch vụ bản quyền chính hãng; không tổ chức sàn trung gian và không tổ chức hoạt động livestream bán hàng).
- **Thời gian vận hành và hỗ trợ:** Đặt hàng và bàn giao tự động 24/7; hỗ trợ trực tiếp 08:00–22:00 hàng ngày (kênh hỗ trợ trực tuyến bổ sung: Telegram `@phohoccode`).

---

### 2. Chính sách bảo mật (Điều 5)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/privacy`

**a) Mục đích và phạm vi thu thập thông tin của người sử dụng:**
- *Mục đích thu thập:* Xác thực tài khoản người mua, tiếp nhận và xử lý đơn đặt hàng trực tuyến; khởi tạo giao dịch thanh toán (chuyển khoản VietQR qua cổng payOS hoặc khấu trừ Số dư ví trả trước nội bộ) và thực hiện bàn giao sản phẩm số, gói tệp tin (`.ZIP`) hoặc kích hoạt dịch vụ số; quản lý lịch sử đơn hàng, hỗ trợ kỹ thuật, tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại, bảo hành và hoàn tiền; đồng bộ thông báo trạng thái đơn hàng qua Telegram Bot khi người mua chủ động liên kết tài khoản; thực hiện nghĩa vụ lưu trữ chứng từ, đối soát kế toán và cung cấp thông tin khi có yêu cầu hợp pháp của cơ quan nhà nước có thẩm quyền.
- *Phạm vi thu thập:* Nền tảng áp dụng nguyên tắc thu thập tối thiểu gồm: (i) Thông tin định danh tài khoản (địa chỉ email, tên hiển thị, mã định danh tài khoản); (ii) Thông tin phục vụ cung ứng dịch vụ nếu gói sản phẩm yêu cầu (email hoặc username đích để nâng cấp gói chính chủ — hệ thống không bao giờ yêu cầu mật khẩu email cá nhân hay mã OTP); (iii) Telegram User ID và Username (chỉ khi người mua chủ động liên kết); (iv) Thông tin giao dịch (mã đơn hàng, sản phẩm/dịch vụ, số tiền thanh toán, trạng thái bàn giao, lịch sử Số dư ví trả trước nội bộ); (v) Dữ liệu kỹ thuật phiên làm việc (cookie phiên đăng nhập `HttpOnly` được mã hóa và mã bảo vệ CSRF, không dùng cookie theo dõi quảng cáo bên thứ ba). PhoStore tuyệt đối không thu thập hay lưu trữ số thẻ ngân hàng, mật khẩu ngân hàng hoặc mã OTP.

**b) Phạm vi sử dụng thông tin:**
- Chỉ sử dụng trong phạm vi nội bộ vận hành nền tảng PhoStore để xác nhận đơn hàng, đối soát thanh toán, cấp phát tệp tin/bản quyền, gửi thông báo kỹ thuật liên quan trực tiếp đến đơn hàng, xử lý bảo hành/đổi trả/chấm dứt dịch vụ/hoàn tiền và phòng chống gian lận giao dịch.
- PhoStore cam kết không mua bán, không trao đổi, không chia sẻ thông tin cá nhân của người sử dụng cho bên thứ ba vì mục đích quảng cáo hoặc tiếp thị thương mại.

**c) Thời gian lưu trữ thông tin:**
- Dữ liệu tài khoản người mua được lưu trữ trong suốt thời gian tài khoản hoạt động cho đến khi người mua yêu cầu hủy bỏ, xóa tài khoản hoặc tự hủy liên kết.
- Dữ liệu giao dịch, đơn hàng và chứng từ đối soát được lưu trữ tối thiểu **03 năm** kể từ ngày giao dịch phát sinh để phục vụ tra cứu bảo hành, giải quyết khiếu nại và tuân thủ pháp luật kế toán, thuế, thương mại điện tử. Hết thời hạn lưu trữ bắt buộc hoặc khi có yêu cầu xóa hợp lệ không thuộc diện lưu trữ bắt buộc, dữ liệu sẽ được xóa vĩnh viễn hoặc ẩn danh hóa an toàn.

**d) Tổ chức, cá nhân có thể được tiếp cận thông tin cá nhân:**
- Chủ quản nền tảng PhoStore (`[TÊN HỘ KINH DOANH]`) và bộ phận kỹ thuật được phân quyền trực tiếp vận hành đơn hàng.
- Đơn vị trung gian thanh toán payOS (tiếp nhận mã đơn hàng và số tiền giao dịch để tạo mã VietQR và trả tín hiệu xác nhận thanh toán tự động).
- Nhà cung cấp hạ tầng xác thực và lưu trữ (Supabase Auth / Google OAuth) phục vụ xác thực đăng nhập an toàn và mã hóa dữ liệu.
- Cơ quan nhà nước có thẩm quyền khi có yêu cầu hợp pháp bằng văn bản theo quy định pháp luật Việt Nam.

**đ) Biện pháp bảo mật thông tin, dữ liệu của người sử dụng và quyền của người sử dụng:**
- Toàn bộ dữ liệu truyền tải được mã hóa qua giao thức HTTPS/TLS; phiên đăng nhập mã hóa AES-256-GCM dưới dạng cookie `HttpOnly` kết hợp kiểm tra CSRF; phân quyền truy cập tệp bàn giao theo đúng chủ sở hữu đơn hàng; cơ sở dữ liệu phân quyền tối thiểu và sao lưu định kỳ. Khi xảy ra sự cố an toàn thông tin, PhoStore áp dụng ngay biện pháp khắc phục, thông báo cho người bị ảnh hưởng và phối hợp cơ quan chức năng theo luật định.
- Người sử dụng có quyền tự kiểm tra, cập nhật, hủy liên kết tại Khu vực tài khoản (`https://phostore.shop/account`), hoặc gửi yêu cầu chỉnh sửa, xóa dữ liệu, rút lại sự đồng ý và khiếu nại về dữ liệu cá nhân trực tiếp qua Email `[EMAIL CHÍNH THỨC]`, Điện thoại `[SỐ ĐIỆN THOẠI CHÍNH THỨC]` hoặc địa chỉ `[ĐỊA CHỈ TRỤ SỞ KINH DOANH]`. PhoStore tiếp nhận và phản hồi xử lý trong vòng tối đa **72 giờ**.

---

### 3. Quyền và nghĩa vụ của các bên (Điều 6)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/terms`

**1. Quyền và nghĩa vụ của Chủ quản nền tảng thương mại điện tử (PhoStore):**
- *Quyền:* Xây dựng, ban hành và cập nhật công khai các điều kiện giao dịch, chính sách giá, thanh toán, bàn giao, đổi trả, cung cấp và chấm dứt dịch vụ phù hợp pháp luật Việt Nam; yêu cầu người mua cung cấp thông tin chính xác phục vụ xác thực, đối soát và bàn giao; từ chối cung cấp dịch vụ, tạm khóa hoặc chấm dứt quyền truy cập tài khoản/đơn hàng khi phát hiện gian lận thanh toán, giả mạo thông tin, tấn công kỹ thuật hoặc sử dụng sản phẩm vào mục đích trái pháp luật.
- *Nghĩa vụ:* Công bố đầy đủ, chính xác, rõ ràng bằng tiếng Việt các thông tin, chính sách theo Chương II Nghị định 248/2026/NĐ-CP tại vị trí dễ nhận biết trên màn hình chính; cung cấp thông tin trung thực về đặc tính kỹ thuật, giá bán, thời hạn sử dụng, điều kiện bảo hành; thực hiện đúng nghĩa vụ bàn giao, bảo hành, đổi trả và hoàn tiền cho các đơn hàng đã thanh toán thành công; vận hành nền tảng an toàn kỹ thuật, bảo vệ dữ liệu cá nhân và giải quyết kịp thời phản ánh, yêu cầu, khiếu nại; không kinh doanh hàng cấm, hàng giả, phần mềm bẻ khóa (crack) hoặc xâm phạm quyền sở hữu trí tuệ; thực hiện đầy đủ nghĩa vụ thuế, tài chính và phối hợp cơ quan nhà nước có thẩm quyền.

**2. Quyền và nghĩa vụ của Người mua:**
- *Quyền:* Được bảo đảm quyền lợi người tiêu dùng, tiếp cận thông tin minh bạch về chủ quản nền tảng, giá cả, điều kiện cung cấp, bảo hành và hoàn tiền trước khi đặt hàng; tự do lựa chọn sản phẩm/dịch vụ, phương thức thanh toán và kiểm tra lại đơn hàng trước khi xác nhận; được nhận đúng, đủ sản phẩm số/dịch vụ đã thanh toán, được bảo vệ dữ liệu cá nhân và gửi phản ánh, khiếu nại, đổi trả, chấm dứt dịch vụ, hoàn tiền theo chính sách công bố.
- *Nghĩa vụ:* Cung cấp thông tin liên hệ và thông tin đầu vào chính xác; tự bảo mật tài khoản và báo ngay cho PhoStore khi phát hiện truy cập trái phép; đọc kỹ mô tả sản phẩm và thanh toán đầy đủ, chính xác giá trị đơn hàng; kiểm tra, lưu trữ an toàn tệp tin/thông tin bản quyền sau khi nhận bàn giao; tuân thủ điều kiện giao dịch của PhoStore và thỏa thuận sử dụng của nhà cung cấp gốc; không sao chép, chia sẻ trái phép hoặc sử dụng sản phẩm vào mục đích vi phạm pháp luật Việt Nam.

**3. Trình tự đặt hàng và xác nhận giao dịch điện tử:**
- Bước 1: Chọn sản phẩm/dịch vụ, xem mô tả kỹ thuật, giá niêm yết và thời hạn bảo hành.
- Bước 2: Kiểm tra toàn bộ thông tin đơn hàng tại trang Thanh toán và chọn phương thức thanh toán.
- Bước 3: Thanh toán qua mã VietQR (payOS) hoặc khấu trừ Số dư ví trả trước nội bộ.
- Bước 4: Hệ thống tự động xác nhận giao dịch và bàn giao sản phẩm số/dịch vụ tại mục Đơn hàng & Bản quyền (`https://phostore.shop/account/orders`).

---

### 4. Phương thức tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại (Điều 7)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/support/complaints`

**1. Các kênh tiếp nhận trực tuyến hoạt động liên tục:**
- Người mua có thể gửi phản ánh, yêu cầu, khiếu nại (ngay cả khi không đăng nhập tài khoản) qua: Email `[EMAIL CHÍNH THỨC]`, Số điện thoại `[SỐ ĐIỆN THOẠI CHÍNH THỨC]`, Địa chỉ `[ĐỊA CHỈ TRỤ SỞ KINH DOANH]`, Telegram `@phohoccode` (`https://t.me/phohoccode`), hoặc trực tiếp trên từng đơn hàng tại mục Đơn hàng & Bản quyền (`https://phostore.shop/account/orders`) / Telegram Bot đã liên kết.
- Tiếp nhận thông tin 24/7; khung giờ hỗ trợ trực tiếp 08:00–22:00 hàng ngày; hoàn toàn miễn phí đối với người khiếu nại.

**2. Trình tự, thủ tục giải quyết:**
- Bước 1 – Gửi và tiếp nhận yêu cầu: Người mua cung cấp mã đơn hàng (`#SS...`), mô tả sự cố, bằng chứng liên quan và yêu cầu giải quyết. PhoStore xác nhận tiếp nhận và ghi nhận theo dõi.
- Bước 2 – Xác minh và đối soát kỹ thuật: Kỹ thuật viên kiểm tra nhật ký hệ thống, đối soát thanh toán từ payOS, Số dư ví và lịch sử cấp phát để xác định nguyên nhân.
- Bước 3 – Thông báo kết quả và phương án xử lý: Nếu lỗi do PhoStore hoặc nguồn cung, tiến hành khắc phục kỹ thuật, cấp đổi tương đương hoặc hoàn tiền 100% theo Chính sách đổi trả/hoàn tiền hoặc Chính sách chấm dứt dịch vụ; nếu lỗi do thao tác cài đặt, hướng dẫn kỹ thuật khắc phục chi tiết.
- Bước 4 – Hoàn tất và đóng hồ sơ: Thực hiện phương án xử lý (cấp lại sản phẩm hoặc hoàn tiền kèm chứng từ) và cập nhật hoàn tất trên hệ thống.

**3. Thời hạn phản hồi và giải quyết:**
- Thời hạn phản hồi xác nhận ban đầu: Thông thường 15–30 phút trong khung giờ hỗ trợ và chậm nhất không quá **24 giờ làm việc**.
- Thời hạn giải quyết khiếu nại về bàn giao, chất lượng sản phẩm/dịch vụ: Tối đa **24 giờ**.
- Thời hạn giải quyết khiếu nại về đổi trả, hoàn tiền hoặc đối soát liên ngân hàng: Từ **24 đến 48 giờ làm việc**, tối đa không quá **03 ngày làm việc** đối với trường hợp cần đối soát liên ngân hàng/đối tác quốc tế.

**4. Công cụ kỹ thuật hỗ trợ theo dõi tiến độ:**
- Trang `Đơn hàng & Bản quyền` (`https://phostore.shop/account/orders`) hiển thị trực tiếp các mốc trạng thái đơn hàng và trạng thái đối soát hoàn tiền; trang `Ví của tôi` (`https://phostore.shop/account/wallet`) lưu lịch sử giao dịch kèm mã tham chiếu; thông báo kết quả tự động qua Telegram Bot và Email.
- Trường hợp thương lượng không thành, tranh chấp được giải quyết tại cơ quan quản lý nhà nước có thẩm quyền về bảo vệ quyền lợi người tiêu dùng hoặc Tòa án nhân dân có thẩm quyền tại Việt Nam.

---

### 5. Chính sách về giá (Điều 8)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/pricing`

- **Đơn vị tiền tệ và niêm yết công khai:** Toàn bộ sản phẩm số, mã bản quyền và dịch vụ trên nền tảng PhoStore được niêm yết công khai bằng **Đồng Việt Nam (VND)** tại danh mục sản phẩm, trang chi tiết sản phẩm, giỏ hàng và màn hình xác nhận thanh toán.
- **Cấu phần giá, thuế và chi phí liên quan:** Giá niêm yết là giá bán cuối cùng người mua phải thanh toán, đã bao gồm nghĩa vụ thuế theo phương pháp kê khai, nộp thuế hiện hành áp dụng đối với Hộ kinh doanh chủ quản theo pháp luật thuế Việt Nam. **Phí xử lý thanh toán: 0 ₫**; **Phí giao hàng/bàn giao trực tuyến: 0 ₫**; không phát sinh phụ phí ẩn. (Phí chuyển tiền liên ngân hàng nếu ngân hàng người mua có áp dụng sẽ theo biểu phí của ngân hàng đó).
- **Nguyên tắc cập nhật và chốt giá:** Hệ thống đối chiếu đơn giá mới nhất trước bước xác nhận thanh toán và cảnh báo rõ nếu giá thay đổi so với lúc thêm vào giỏ. Khi người mua tạo mã thanh toán VietQR hoặc xác nhận khấu trừ Số dư ví, tổng số tiền được cố định trong suốt thời hạn phiên giao dịch (15 phút đối với mã VietQR).
- **Mã giảm giá & khuyến mại:** Nếu có mã giảm giá hợp lệ, mức giảm và tổng tiền thực trả hiển thị rõ trước khi xác nhận; mỗi đơn áp dụng tối đa 01 mã và không quy đổi tiền mặt.

---

### 6. Các điều kiện hoặc hạn chế trong việc cung cấp hàng hóa hoặc dịch vụ (Điều 9)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/conditions`

- **Điều kiện đối với người mua:** Có đầy đủ năng lực hành vi dân sự theo quy định pháp luật, sử dụng tài khoản hợp lệ trên nền tảng PhoStore, cung cấp chính xác thông tin đầu vào nếu gói nâng cấp chính chủ yêu cầu (hệ thống không bao giờ yêu cầu mật khẩu email hay mã OTP) và thanh toán hợp lệ bằng VND trong thời hạn phiên thanh toán.
- **Giới hạn về thời gian cung cấp:** Đặt hàng, thanh toán và bàn giao sản phẩm có sẵn trong kho tự động hoạt động **24/7**. Các gói dịch vụ cần thao tác kích hoạt thủ công và hỗ trợ trực tiếp xử lý trong khung giờ **08:00 – 22:00 hàng ngày** (đơn phát sinh sau 22:00 được tiếp nhận vào hàng đợi và xử lý từ 08:00 hôm sau, tổng thời gian tối đa không quá 24 giờ). Mã VietQR có hiệu lực **15 phút**.
- **Giới hạn về phạm vi địa lý:** Cung cấp trực tuyến trên toàn lãnh thổ Việt Nam thông qua Internet, thanh toán nội địa bằng VND qua mạng lưới ngân hàng Việt Nam (Napas VietQR). Trường hợp mã bản quyền/dịch vụ có giới hạn vùng lãnh thổ theo quy định của nhà phát triển gốc, thông tin giới hạn vùng được công bố cụ thể tại trang chi tiết sản phẩm.
- **Giới hạn số lượng và tồn kho:** Giới hạn theo tồn kho thực tế hiển thị công khai (một số gói nâng cấp chính chủ giới hạn 01 gói/đơn).
- **Trường hợp từ chối cung ứng & cam kết không kinh doanh hàng cấm:** PhoStore có quyền tạm dừng hoặc từ chối tạo đơn khi hết tồn kho, giá nguồn biến động vượt ngưỡng an toàn trước khi thanh toán, hoặc phát hiện gian lận/lạm dụng hệ thống. Cam kết tuyệt đối không kinh doanh phần mềm bẻ khóa (crack), mã độc hay bất kỳ hàng hóa, dịch vụ thuộc danh mục cấm theo pháp luật Việt Nam.

---

### 7. Chính sách thanh toán (Điều 10)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/payment`

**1. Các phương thức thanh toán được chấp nhận (miễn phí xử lý giao dịch 0 ₫, hoạt động 24/7):**
- **Chuyển khoản ngân hàng qua mã VietQR (cổng trung gian thanh toán payOS):** Hỗ trợ tất cả ứng dụng Mobile Banking tại Việt Nam và các ví điện tử hỗ trợ chuẩn Napas VietQR. Mã QR hiệu lực 15 phút chứa sẵn số tiền, tài khoản thụ hưởng và nội dung chuyển khoản gắn với mã đơn; hệ thống tự động xác nhận và bàn giao trong 5–15 giây sau khi chuyển khoản thành công.
- **Thanh toán bằng Số dư ví trả trước nội bộ ("Ví của tôi"):** Người mua nạp trước tiền bằng VietQR qua payOS (phí nạp 0 ₫) để thanh toán nhanh đơn hàng trên website PhoStore. Đây là số dư ghi nhận trả trước nội bộ chỉ dùng để mua sản phẩm/dịch vụ trên PhoStore, không phải ví điện tử hay tổ chức trung gian thanh toán, không chuyển tiền giữa các người dùng và không thanh toán ngoài phạm vi website.
- Nền tảng không áp dụng thanh toán tiền mặt khi nhận hàng (COD) do sản phẩm/dịch vụ bàn giao hoàn toàn trực tuyến.

**2. Phương thức hoàn tiền khi đổi trả hàng hoặc chấm dứt dịch vụ:**
- Đơn thanh toán qua VietQR: Hoàn 100% giá trị hợp lệ bằng **chuyển khoản ngân hàng trực tiếp** về tài khoản ngân hàng chính chủ của người mua (phí chuyển khoản do PhoStore chịu).
- Đơn thanh toán bằng Số dư ví nội bộ: Hoàn 100% giá trị hợp lệ vào **Số dư ví trên tài khoản PhoStore** hoặc **chuyển khoản ngân hàng chính chủ** theo yêu cầu người mua.
- Thời hạn hoàn tiền: Từ **24 đến 48 giờ làm việc** kể từ khi hoàn tất đối soát và nhận đủ thông tin tài khoản nhận tiền.

**3. An toàn giao dịch & xử lý sự cố:**
- Thanh toán VietQR kết nối qua đơn vị trung gian thanh toán payOS tuân thủ quy định Ngân hàng Nhà nước Việt Nam; PhoStore không lưu trữ thông tin thẻ, mật khẩu hay OTP ngân hàng. Nếu tài khoản đã trừ tiền nhưng đơn chưa cập nhật sau 03 phút, người mua gửi biên lai kèm mã đơn qua các kênh hỗ trợ để đối soát trực tiếp với payOS và hoàn tất cấp phát hoặc hoàn tiền.

---

### 8. Chính sách về ưu tiên hiển thị (Điều 11)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/display-priority`

- **Các tiêu chí chính được sử dụng để hiển thị và sắp xếp hàng hóa, dịch vụ:**
  1. *Thứ tự mặc định (Mới nhất):* Sắp xếp theo thời điểm cập nhật/đăng bán mới nhất trên hệ thống.
  2. *Mức độ phù hợp với từ khóa tìm kiếm:* Lọc theo sự trùng khớp tên sản phẩm và mô tả với từ khóa người mua nhập.
  3. *Nhóm danh mục sản phẩm:* Phân loại theo nhóm công cụ, phần mềm, tài nguyên số.
  4. *Trạng thái tồn kho sẵn có:* Phân biệt rõ Còn hàng, Tạm hết hàng, Kiểm tra khi đặt.
  5. *Mức giá bán niêm yết (VND):* Sắp xếp theo giá từ thấp đến cao hoặc từ cao đến thấp.
  6. *Khu vực sản phẩm nổi bật tại Trang chủ:* Hiển thị các sản phẩm tiêu biểu theo danh mục chính để tham khảo nhanh.
- **Cam kết không có cơ chế trả phí ưu tiên hiển thị:** PhoStore là nền tảng kinh doanh trực tiếp, không bán vị trí quảng cáo, không thu phí đẩy hiển thị của bên thứ ba và không dùng lịch sử tìm kiếm để thay đổi giá bán.
- **Hướng dẫn người mua tự tùy chọn tiêu chí hiển thị:** Tại thanh bộ lọc trên trang Danh mục sản phẩm (`https://phostore.shop/products`), người mua chủ động nhập từ khóa tìm kiếm, chọn danh mục, chọn trạng thái tồn kho và chọn thứ tự sắp xếp (*Mới nhất*, *Giá: Thấp đến cao*, *Giá: Cao đến thấp*); kết quả cập nhật ngay theo lựa chọn của người mua.

---

### 9. Chính sách giao hàng (Điều 13)
*(Lưu ý: Không đưa Điều 12 – Quy chế livestream bán hàng vì PhoStore không có hoạt động livestream.)*
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/delivery`

- **Phương thức giao hàng điện tử trực tuyến (phí giao hàng: 0 ₫):** Toàn bộ hàng hóa trên PhoStore là hàng hóa số (tệp tin `.ZIP`, mã bản quyền, tài nguyên lập trình), được bàn giao hoàn toàn trực tuyến ngay sau khi xác nhận thanh toán (không kinh doanh hàng hóa vật lý và không phát sinh đơn vị vận chuyển/bưu chính vật lý). Các kênh bàn giao gồm: (i) hiển thị trực tiếp mã bản quyền/thông tin kích hoạt tại trang chi tiết đơn hàng; (ii) tải xuống tệp tin bảo mật `.ZIP` tại `https://phostore.shop/account/orders`; (iii) gửi thông báo tóm tắt qua Telegram Bot nếu người mua đã liên kết.
- **Thời hạn ước tính giao hàng:** Từ **05 giây đến 03 phút** (24/7) đối với sản phẩm có sẵn trong kho tự động; từ **15 phút đến tối đa 24 giờ** đối với sản phẩm cần xử lý kỹ thuật hoặc xác nhận đối tác.
- **Giới hạn địa lý:** Bàn giao trực tuyến trên toàn lãnh thổ Việt Nam (không giới hạn tỉnh/thành phố). Giới hạn vùng kích hoạt phần mềm của nhà phát triển gốc (nếu có) được ghi rõ tại trang chi tiết từng sản phẩm.
- **Chính sách kiểm tra hàng hóa khi tiếp nhận:** Người mua kiểm tra ngay tên gói, số lượng, khả năng giải nén tệp `.ZIP` và tính hợp lệ của mã kích hoạt theo hướng dẫn đính kèm; tải bản sao dự phòng (lịch sử đơn hàng và liên kết tải được lưu trữ tối thiểu 03 năm trên tài khoản). Nếu phát hiện lỗi hoặc sai mô tả, báo ngay để đổi mới hoặc hoàn tiền 100%.
- **Xử lý khi giao hàng chậm trễ:** Nếu quá thời hạn ước tính chưa bàn giao được, PhoStore chủ động thông báo nguyên nhân và thời gian khắc phục; quá **24 giờ** không bàn giao được, người mua có quyền hủy đơn và nhận hoàn trả 100% số tiền đã thanh toán (0 ₫ chi phí).

---

### 10. Chính sách về đổi trả hàng và hoàn tiền (Điều 14)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/refund`

- **Điều kiện về hàng hóa được đổi trả và hoàn tiền:**
  - *Được chấp nhận đổi mới hoặc hoàn tiền 100%:* (i) Đã thanh toán thành công nhưng không thể bàn giao trong vòng 24 giờ do hết kho nguồn hoặc lỗi kỹ thuật; (ii) Hàng hóa số bàn giao sai khác so với mô tả kỹ thuật công bố; (iii) Tệp `.ZIP` hỏng không giải nén được hoặc mã kích hoạt không hợp lệ từ thời điểm bàn giao mà PhoStore không khắc phục/thay thế được trong vòng 24 giờ; (iv) Đơn chưa thanh toán có thể tự hủy bất kỳ lúc nào.
  - *Không áp dụng đổi trả, hoàn tiền:* Sản phẩm số đã bàn giao đúng mô tả, hoạt động bình thường nhưng người mua thay đổi nhu cầu cá nhân/mua nhầm phiên bản sau khi đã tiếp nhận dữ liệu; lỗi do người mua vi phạm điều khoản nhà phát triển gốc; hoặc quá thời hạn yêu cầu đổi trả/bảo hành.
- **Thời hạn yêu cầu đổi trả và hoàn tiền:** Trong vòng **07 ngày** kể từ thời điểm bàn giao thành công (hoặc dài hơn theo thời hạn bảo hành ghi cụ thể trên từng sản phẩm); đối với đơn chưa bàn giao được, yêu cầu hủy và hoàn tiền ngay khi quá **24 giờ** kể từ lúc thanh toán.
- **Quy trình tiếp nhận và xử lý:** Bước 1: Người mua gửi yêu cầu tại đơn hàng trên `https://phostore.shop/account/orders` hoặc Email/SĐT/Telegram `@phohoccode` kèm mã đơn (`#SS...`) và bằng chứng lỗi → Bước 2: Đối soát kỹ thuật tối đa **24 giờ làm việc** → Bước 3: Thông báo kết quả và thống nhất đổi mới hoặc hoàn tiền → Bước 4: Cấp đổi trong 24 giờ hoặc hoàn tiền trong **24–48 giờ làm việc** kèm chứng từ đối soát.
- **Phương thức đổi trả và hoàn tiền:** Đổi hàng bằng cách cấp mới trực tuyến tệp tin/mã bản quyền thay thế ngay trên trang đơn hàng; hoàn tiền qua chuyển khoản ngân hàng chính chủ (đối với đơn VietQR) hoặc hoàn về Số dư ví nội bộ / chuyển khoản ngân hàng chính chủ theo yêu cầu người mua (đối với đơn Số dư ví).
- **Chi phí hoàn trả của các bên:** Người mua **không phải chịu bất kỳ chi phí nào (0 ₫)**; toàn bộ chi phí kỹ thuật cấp đổi và phí chuyển khoản hoàn tiền do PhoStore chi trả 100%.

---

### 11. Chính sách về phương thức cung cấp dịch vụ (Điều 15)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/service-delivery`

- **Phương thức cung cấp dịch vụ trực tuyến:** Toàn bộ dịch vụ tại PhoStore là dịch vụ số kích hoạt trực tuyến (không có dịch vụ đặt trước đến địa điểm vật lý): (i) cấp thông tin truy cập/gói kích hoạt tự động trên trang đơn hàng (05 giây – 03 phút); hoặc (ii) nâng cấp trực tiếp trên tài khoản chính chủ của người mua theo Email/Username đã cung cấp (15 phút – tối đa 24 giờ).
- **Thời hạn sử dụng dịch vụ:** Theo đúng chu kỳ gói dịch vụ người mua chọn (ví dụ: 01 tháng, 03 tháng, 06 tháng, 12 tháng hoặc thời hạn bản quyền cụ thể) tính từ thời điểm kích hoạt thành công; hiển thị rõ trên từng sản phẩm trước khi thanh toán.
- **Loại thiết bị điện tử phù hợp:** Máy tính cá nhân (Windows, macOS, Linux), điện thoại thông minh và máy tính bảng (iOS, Android) có kết nối Internet và trình duyệt/ứng dụng chính thức của nhà phát triển phần mềm tương ứng.
- **Số lượng thiết bị được phép sử dụng đồng thời:** Gói nâng cấp chính chủ/tài khoản riêng tuân theo giới hạn tiêu chuẩn của nhà phát triển gốc (thường 01–05 thiết bị tùy gói); gói tài khoản cấp theo suất/slot áp dụng **01 thiết bị đồng thời** (hoặc ghi rõ tại trang chi tiết dịch vụ).
- **Cách sử dụng và tính năng chính:** Tính năng chính của từng gói được mô tả đầy đủ tại tab *Mô tả sản phẩm* trên trang chi tiết dịch vụ. Người mua mở đơn hàng tại `https://phostore.shop/account/orders`, làm theo mục *Hướng dẫn sử dụng* đính kèm để đăng nhập/kích hoạt và kiểm tra trạng thái bản quyền trên ứng dụng chính thức.
- **Các hạn chế trong quá trình sử dụng dịch vụ:** Tuân thủ hạn mức sử dụng công bằng (Quota/Rate Limit) của nhà phát triển gốc; không chia sẻ vượt quá số thiết bị cho phép, không dùng công cụ tự động hóa trái phép và không tự ý đổi thông tin định danh đối với gói tài khoản có quy định cố định thông tin đăng nhập; chất lượng kết nối phụ thuộc hạ tầng mạng của người mua và lịch bảo trì của nhà phát triển gốc.

---

### 12. Chính sách chấm dứt dịch vụ và hoàn tiền (Điều 16)
**Đường liên kết công khai trên nền tảng:** `https://phostore.shop/policies/service-termination`

**1. Các trường hợp chấm dứt dịch vụ và cách thức giải quyết hậu quả pháp lý:**
- *Hết thời hạn gói dịch vụ:* Dịch vụ tự động kết thúc khi hết chu kỳ (không tự động gia hạn trừ tiền), không phát sinh nghĩa vụ tài chính mới; dữ liệu lịch sử đơn hàng tiếp tục lưu trữ theo Chính sách bảo mật.
- *Người mua chủ động yêu cầu chấm dứt trước hạn:* Giải quyết thời điểm chấm dứt, thanh toán phí và hoàn tiền theo Mục 2 và Mục 4 dưới đây.
- *PhoStore không thể tiếp tục cung cấp dịch vụ trong thời hạn bảo hành:* Khi dịch vụ gián đoạn vĩnh viễn do nguồn cung/nhà phát triển gốc mà không thể khắc phục hoặc cấp đổi trong vòng 24 giờ, hợp đồng chấm dứt và PhoStore hoàn trả phần giá trị dịch vụ chưa sử dụng (hoặc 100% nếu lỗi phát sinh ngay khi kích hoạt).
- *Chấm dứt do vi phạm nghiêm trọng điều khoản:* PhoStore có quyền chấm dứt quyền sử dụng khi người mua gian lận thanh toán, sử dụng trái pháp luật Việt Nam hoặc chia sẻ/phá hoại gây khóa tài khoản trái quy định; không hoàn phí đã thanh toán.
- *Sự kiện bất khả kháng:* Hai bên đối soát và giải quyết công bằng theo phần dịch vụ thực tế đã cung cấp.

**2. Thời điểm hợp đồng chấm dứt hiệu lực và thanh toán phí khi người mua chủ động chấm dứt:**
- Thời điểm hợp đồng dịch vụ chấm dứt hiệu lực được tính **ngay từ thời điểm người mua gửi thông báo chấm dứt hợp lệ** qua hệ thống đơn hàng hoặc các kênh tiếp nhận chính thức (Email, Hotline, Telegram).
- Nếu dịch vụ chưa kích hoạt: chấm dứt ngay, không mất phí (hoàn 100% nếu đã thanh toán).
- Nếu dịch vụ đã kích hoạt và hoạt động bình thường đúng cam kết: người mua chỉ thanh toán phí gói trả trước ban đầu, không phát sinh bất kỳ phí phạt chấm dứt hay phí duy trì nào về sau; nếu có lỗi thuộc trách nhiệm PhoStore thì được hoàn phần phí chưa sử dụng theo Mục 4.
- Trường hợp người mua đóng tài khoản PhoStore mà còn số dư hợp lệ trong *Ví của tôi*, PhoStore đối soát và hoàn trả về tài khoản ngân hàng chính chủ trước khi đóng tài khoản.

**3. Quy trình và thời hạn phản hồi khi người mua gửi thông báo chấm dứt dịch vụ:**
- Bước 1: Người mua gửi thông báo chấm dứt kèm mã đơn hàng (`#SS...`), email đăng ký và lý do qua trang `Đơn hàng & Bản quyền`, Email `[EMAIL CHÍNH THỨC]`, Điện thoại `[SỐ ĐIỆN THOẠI CHÍNH THỨC]` hoặc Telegram `@phohoccode`.
- Bước 2: PhoStore phản hồi xác nhận tiếp nhận trong vòng **15–30 phút** (khung giờ 08:00–22:00) và chậm nhất **không quá 24 giờ làm việc**.
- Bước 3: Trong vòng tối đa **24 giờ làm việc**, đối soát trạng thái kích hoạt/thời gian sử dụng thực tế, gửi xác nhận chấm dứt dịch vụ và thông báo số tiền hoàn (nếu có).
- Bước 4: Hoàn tiền theo Mục 4 và gửi chứng từ xác nhận hoàn tất.

**4. Cách thức hoàn tiền khi chấm dứt dịch vụ:**
- *Nguyên tắc tính tiền hoàn:* Hoàn **100%** nếu chưa kích hoạt hoặc lỗi ngay khi bàn giao không khắc phục được trong 24 giờ; hoàn theo tỷ lệ thời gian chưa sử dụng đối với dịch vụ bị gián đoạn vĩnh viễn trong thời hạn bảo hành theo công thức: `Số tiền hoàn = (Giá trị đơn hàng đã thanh toán ÷ Tổng số ngày của gói dịch vụ) × Số ngày sử dụng còn lại`.
- *Phương thức và thời hạn hoàn tiền:* Chuyển khoản ngân hàng trực tiếp về tài khoản ngân hàng chính chủ của người mua (hoặc hoàn về Số dư ví nội bộ nếu thanh toán bằng Số dư ví và người mua đồng ý), hoàn tất trong vòng **24 đến 48 giờ làm việc** kể từ khi xác nhận số tiền hoàn và nhận đủ thông tin tài khoản.
- *Chi phí hoàn tiền:* **0 ₫** đối với người mua (PhoStore chịu 100% phí chuyển khoản ngân hàng nếu có).
