import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';

export const metadata: Metadata = {
  title: 'Điều khoản sử dụng dịch vụ | PhoStore',
  description:
    'Quy định chung về điều kiện giao kết hợp đồng, quyền lợi và nghĩa vụ của người mua khi sử dụng website thương mại điện tử PhoStore.',
};

const TOC = [
  { id: 'gioi-thieu', title: '1. Giới thiệu & Phạm vi áp dụng' },
  { id: 'tai-khoan', title: '2. Tài khoản & Bảo mật' },
  { id: 'hang-hoa-so', title: '3. Bản quyền & Giới hạn sử dụng sản phẩm số' },
  { id: 'giao-ket-hop-dong', title: '4. Trình tự đặt hàng & Xác nhận giao dịch' },
  { id: 'trach-nhiem-cac-ben', title: '5. Quyền và nghĩa vụ của các bên' },
  { id: 'mien-tru-trach-nhiem', title: '6. Giới hạn trách nhiệm pháp lý' },
  { id: 'dieu-chinh-dieu-khoan', title: '7. Sửa đổi & Hiệu lực thi hành' },
];

export default function TermsPage() {
  return (
    <PolicyLayout
      badge="Quy chế giao dịch điện tử"
      title="Điều khoản sử dụng dịch vụ"
      description="Quy chế hoạt động và điều khoản giao kết hợp đồng mua bán sản phẩm số tại PhoStore."
      lastUpdated="15/11/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="gioi-thieu" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Giới thiệu & Phạm vi áp dụng
          </h2>
          <p>
            Chào mừng Quý khách đến với website thương mại điện tử <strong>PhoStore</strong> (gọi tắt
            là &ldquo;PhoStore&rdquo;). Website chuyên phân phối các sản phẩm và dịch vụ công nghệ
            số, bao gồm tài nguyên lập trình, công cụ phát triển phần mềm và tài khoản dịch vụ bản
            quyền dành riêng cho cộng đồng lập trình viên và người dùng công nghệ.
          </p>
          <p>
            Bằng việc truy cập, đăng ký tài khoản hoặc tiến hành đặt mua hàng trên PhoStore, Quý khách
            xác nhận đã đọc, hiểu rõ và đồng ý tuân thủ toàn bộ các điều khoản và điều kiện được nêu
            trong văn bản này, cùng các chính sách liên quan được công bố công khai trên website.
          </p>
        </section>

        {/* Section 2 */}
        <section id="tai-khoan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Tài khoản & Bảo mật
          </h2>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong>Đăng nhập tài khoản:</strong> Khách hàng có thể sử dụng website bằng cách đăng nhập
              bằng tài khoản Google, Email/Mật khẩu hoặc liên kết tài khoản qua Telegram Bot
              chính thức.
            </li>
            <li>
              <strong>Bảo mật thông tin đăng nhập:</strong> Khách hàng có trách nhiệm tự bảo mật tài
              khoản, email và mật khẩu của mình. Quý khách phải thông báo ngay cho PhoStore khi phát
              hiện có dấu hiệu truy cập trái phép.
            </li>
            <li>
              <strong>Tính xác thực của thông tin:</strong> Khách hàng cam kết cung cấp thông tin liên
              hệ (email, tài khoản nhận hàng) chính xác để đảm bảo nhận được thông tin bàn giao đơn
              hàng và các thông báo hỗ trợ kỹ thuật kịp thời.
            </li>
          </ul>
        </section>

        {/* Section 3 */}
        <section id="hang-hoa-so" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Bản quyền & Giới hạn sử dụng sản phẩm số
          </h2>
          <p>
            Các sản phẩm được cung cấp trên PhoStore là sản phẩm vô hình (digital goods). Khách hàng
            được cấp quyền truy cập, kích hoạt hoặc tải về để sử dụng theo đúng phạm vi và quy cách
            mô tả của từng gói sản phẩm:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              Khách hàng cam kết không sao chép, chia sẻ công khai, bán lại trái phép hoặc phân phối
              lại các gói tài nguyên, thông tin bản quyền và tệp tin bàn giao nhận được từ PhoStore.
            </li>
            <li>
              Khách hàng có nghĩa vụ tuân thủ thỏa thuận sử dụng dịch vụ của nhà phát triển hoặc đơn
              vị cung cấp nền tảng gốc (ví dụ: OpenAI, Microsoft, JetBrains, v.v.).
            </li>
            <li>
              PhoStore có quyền từ chối cung cấp dịch vụ hoặc khóa quyền truy cập đơn hàng nếu phát
              hiện hành vi gian lận, lạm dụng hệ thống hoặc cố ý phát tán mã độc.
            </li>
          </ul>
        </section>

        {/* Section 4 */}
        <section id="giao-ket-hop-dong" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Trình tự đặt hàng & Xác nhận giao dịch
          </h2>
          <p>
            Quy trình giao kết hợp đồng mua bán điện tử trên website diễn ra qua các bước chuẩn hóa:
          </p>
          <ol className="list-decimal pl-5 space-y-2">
            <li>
              <strong>Lựa chọn sản phẩm:</strong> Khách hàng xem xét thông tin mô tả, thông số kỹ
              thuật, giá cả niêm yết (đã bao gồm các chi phí hiện hành) và bấm mua hàng.
            </li>
            <li>
              <strong>Khởi tạo cổng thanh toán:</strong> Hệ thống sinh mã đơn hàng duy nhất và xuất mã
              VietQR thanh toán trực tiếp qua cổng thanh toán trung gian payOS.
            </li>
            <li>
              <strong>Xác nhận thanh toán:</strong> Khi khách hàng hoàn tất chuyển khoản đúng số tiền
              và nội dung, cổng payOS sẽ tự động gửi xác nhận giao dịch thành công về hệ thống PhoStore
              ngay lập tức.
            </li>
            <li>
              <strong>Bàn giao sản phẩm số:</strong> Ngay khi xác nhận giao dịch thành công, hệ thống
              tự động cấp phát thông tin kích hoạt, hiển thị dữ liệu bản quyền và kích hoạt liên kết tải
              gói tệp tin (.ZIP) trong tài khoản khách hàng.
            </li>
          </ol>
        </section>

        {/* Section 5 */}
        <section id="trach-nhiem-cac-ben" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Quyền và nghĩa vụ của các bên
          </h2>
          <div className="space-y-3">
            <div>
              <h3 className="font-semibold text-slate-900">Quyền và trách nhiệm của PhoStore:</h3>
              <ul className="list-disc pl-5 space-y-1 pt-1 text-slate-600">
                <li>Cung cấp đúng, đủ sản phẩm số theo đơn đặt hàng đã thanh toán thành công.</li>
                <li>Bảo mật dữ liệu cá nhân của khách hàng theo đúng quy định pháp luật.</li>
                <li>
                  Hỗ trợ kỹ thuật, giải đáp thắc mắc và tiếp nhận khiếu nại thông qua các kênh công
                  bố chính thức.
                </li>
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Quyền và trách nhiệm của Khách hàng:</h3>
              <ul className="list-disc pl-5 space-y-1 pt-1 text-slate-600">
                <li>Thanh toán đầy đủ, chính xác giá trị đơn hàng theo mã VietQR do hệ thống tạo.</li>
                <li>
                  Kiểm tra và lưu trữ an toàn các thông tin bản quyền và tệp tin tải về sau khi nhận
                  hàng.
                </li>
                <li>
                  Không sử dụng sản phẩm số do PhoStore cung cấp vào mục đích vi phạm pháp luật nước
                  Cộng hòa Xã hội Chủ nghĩa Việt Nam.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Section 6 */}
        <section id="mien-tru-trach-nhiem" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            6. Giới hạn trách nhiệm pháp lý
          </h2>
          <p>
            PhoStore cam kết tối đa hóa sự ổn định của hệ thống. Tuy nhiên, chúng tôi được miễn trừ
            trách nhiệm trong các trường hợp bất khả kháng sau:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>Sự cố đường truyền mạng diện rộng, gián đoạn kết nối của các nhà mạng viễn thông.</li>
            <li>
              Hệ thống xử lý của ngân hàng đối tác hoặc cổng payOS đang trong phiên bảo trì định kỳ
              được thông báo trước.
            </li>
            <li>
              Nhà cung cấp nền tảng gốc quốc tế thay đổi đột ngột chính sách sử dụng hoặc điều khoản dịch
              vụ toàn cầu ngoài tầm kiểm soát hợp lý của PhoStore.
            </li>
          </ul>
        </section>

        {/* Section 7 */}
        <section id="dieu-chinh-dieu-khoan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            7. Sửa đổi & Hiệu lực thi hành
          </h2>
          <p>
            PhoStore có quyền điều chỉnh, bổ sung nội dung Điều khoản này khi cần thiết để phù hợp
            với quy định pháp luật hiện hành và định hướng vận hành. Các thay đổi sẽ có hiệu lực ngay
            khi được đăng tải trên website.
          </p>
          <p>
            Để tìm hiểu thêm về quy trình mua hàng và chính sách bảo vệ người tiêu dùng, Quý khách có
            thể tham khảo thêm{' '}
            <Link href="/policies/privacy" className="text-brand-700 font-semibold hover:underline">
              Chính sách bảo mật
            </Link>
            ,{' '}
            <Link href="/policies/payment" className="text-brand-700 font-semibold hover:underline">
              Chính sách thanh toán
            </Link>{' '}
            và{' '}
            <Link href="/support/complaints" className="text-brand-700 font-semibold hover:underline">
              Quy trình giải quyết khiếu nại
            </Link>
            .
          </p>
        </section>
      </div>
    </PolicyLayout>
  );
}
