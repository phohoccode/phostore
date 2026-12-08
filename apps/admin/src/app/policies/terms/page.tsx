import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Quyền và nghĩa vụ của các bên | PhoStore',
  description:
    'Quy định về quyền và nghĩa vụ của Chủ quản nền tảng thương mại điện tử kinh doanh trực tiếp PhoStore và Người mua theo Điều 6 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'pham-vi-ap-dung', title: '1. Phạm vi áp dụng & Mô hình nền tảng' },
  { id: 'quyen-nghia-vu-chu-quan', title: '2. Quyền và nghĩa vụ của Chủ quản nền tảng (PhoStore)' },
  { id: 'quyen-nghia-vu-nguoi-mua', title: '3. Quyền và nghĩa vụ của Người mua' },
  { id: 'giao-ket-hop-dong', title: '4. Trình tự đặt hàng và xác nhận giao dịch điện tử' },
  { id: 'so-huu-tri-tue', title: '5. Quyền sở hữu trí tuệ & Phạm vi sử dụng sản phẩm số' },
  { id: 'hieu-luc-dieu-chinh', title: '6. Hiệu lực và điều chỉnh quy định' },
];

export default function TermsPage() {
  return (
    <PolicyLayout
      badge="Điều 6 • Nghị định 248/2026/NĐ-CP"
      title="Quyền và nghĩa vụ của các bên"
      description="Quy định minh bạch về quyền và nghĩa vụ của Chủ quản nền tảng thương mại điện tử kinh doanh trực tiếp PhoStore và Người mua khi giao dịch trên hệ thống."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* 1. Phạm vi áp dụng */}
        <section id="pham-vi-ap-dung" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Phạm vi áp dụng &amp; Mô hình nền tảng
          </h2>
          <p>
            Website <strong>PhoStore</strong> là <strong>nền tảng thương mại điện tử kinh doanh trực tiếp có chức năng đặt hàng trực tuyến</strong>{' '}
            do chủ quản nền tảng trực tiếp vận hành để cung cấp sản phẩm số, công cụ lập trình và
            dịch vụ bản quyền chính hãng đến người mua (không phải sàn giao dịch trung gian cho bên
            thứ ba mở gian hàng).
          </p>
          <p>
            Văn bản này quy định cụ thể quyền và nghĩa vụ giữa Chủ quản nền tảng và Người mua theo{' '}
            <strong>Điều 6 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> quy định chi tiết một
            số điều của Luật Thương mại điện tử số 122/2025/QH15.
          </p>
        </section>

        {/* 2. Quyền và nghĩa vụ của Chủ quản nền tảng */}
        <section id="quyen-nghia-vu-chu-quan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Quyền và nghĩa vụ của Chủ quản nền tảng (PhoStore)
          </h2>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900">2.1. Quyền của Chủ quản nền tảng:</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                Xây dựng, ban hành và cập nhật công khai các điều kiện giao dịch, chính sách giá,
                thanh toán, bàn giao, đổi trả, cung cấp và chấm dứt dịch vụ phù hợp quy định pháp
                luật Việt Nam.
              </li>
              <li>
                Yêu cầu người mua cung cấp thông tin chính xác, hợp lệ để xác thực tài khoản, đối
                soát thanh toán và bàn giao sản phẩm/dịch vụ đúng đối tượng.
              </li>
              <li>
                Từ chối cung cấp dịch vụ, tạm khóa hoặc chấm dứt quyền truy cập tài khoản/đơn hàng
                khi phát hiện hành vi gian lận thanh toán, giả mạo thông tin, tấn công kỹ thuật hoặc
                sử dụng sản phẩm số vào mục đích vi phạm pháp luật.
              </li>
            </ul>
          </div>

          <div className="space-y-2 pt-1">
            <h3 className="font-semibold text-slate-900">2.2. Nghĩa vụ của Chủ quản nền tảng:</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                Công bố đầy đủ, chính xác, rõ ràng bằng tiếng Việt các thông tin, chính sách theo
                Chương II Nghị định số 248/2026/NĐ-CP tại vị trí dễ nhận biết trên màn hình chính
                của nền tảng.
              </li>
              <li>
                Cung cấp thông tin trung thực, chính xác về đặc tính kỹ thuật, giá bán, thời hạn sử
                dụng, điều kiện bảo hành của từng sản phẩm số và dịch vụ niêm yết.
              </li>
              <li>
                Thực hiện đúng nghĩa vụ bàn giao sản phẩm/dịch vụ, bảo hành, đổi trả và hoàn tiền
                đối với các đơn hàng đã thanh toán thành công theo chính sách công bố.
              </li>
              <li>
                Vận hành nền tảng an toàn kỹ thuật, bảo vệ dữ liệu cá nhân của người mua theo{' '}
                <Link href="/policies/privacy" className="text-brand-700 font-semibold hover:underline">
                  Chính sách bảo mật
                </Link>
                ; tiếp nhận và giải quyết kịp thời mọi phản ánh, yêu cầu, khiếu nại theo{' '}
                <Link href="/support/complaints" className="text-brand-700 font-semibold hover:underline">
                  Điều 7
                </Link>
                .
              </li>
              <li>
                Tuyệt đối không kinh doanh hàng hóa, dịch vụ thuộc danh mục cấm, hàng giả, phần mềm
                bẻ khóa (crack) hoặc xâm phạm quyền sở hữu trí tuệ; thực hiện đầy đủ nghĩa vụ thuế,
                tài chính và phối hợp với cơ quan quản lý nhà nước có thẩm quyền khi có yêu cầu.
              </li>
            </ul>
          </div>
        </section>

        {/* 3. Quyền và nghĩa vụ của Người mua */}
        <section id="quyen-nghia-vu-nguoi-mua" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Quyền và nghĩa vụ của Người mua
          </h2>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900">3.1. Quyền của Người mua:</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                Được bảo đảm đầy đủ quyền lợi người tiêu dùng theo quy định pháp luật; được tiếp cận
                thông tin minh bạch về chủ quản nền tảng, giá cả, điều kiện cung cấp, bảo hành và
                hoàn tiền trước khi đặt hàng.
              </li>
              <li>
                Được tự do lựa chọn sản phẩm/dịch vụ, phương thức thanh toán phù hợp và kiểm tra lại
                toàn bộ thông tin đơn hàng trước khi xác nhận thanh toán.
              </li>
              <li>
                Được nhận đúng, đủ sản phẩm số/dịch vụ đã thanh toán; được bảo vệ dữ liệu cá nhân;
                được quyền gửi phản ánh, yêu cầu hỗ trợ, khiếu nại, đổi trả, chấm dứt dịch vụ và
                hoàn tiền theo các chính sách đã công bố.
              </li>
            </ul>
          </div>

          <div className="space-y-2 pt-1">
            <h3 className="font-semibold text-slate-900">3.2. Nghĩa vụ của Người mua:</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                Cung cấp thông tin liên hệ và thông tin đầu vào phục vụ đơn hàng chính xác; tự bảo
                mật thông tin đăng nhập tài khoản của mình và thông báo ngay cho PhoStore khi phát
                hiện dấu hiệu truy cập trái phép.
              </li>
              <li>
                Đọc kỹ mô tả sản phẩm, điều kiện áp dụng và thanh toán đầy đủ, chính xác giá trị đơn
                hàng theo đúng cú pháp/hướng dẫn thanh toán của hệ thống.
              </li>
              <li>
                Kiểm tra, lưu trữ an toàn tệp tin/thông tin bản quyền sau khi nhận bàn giao; tuân
                thủ điều kiện giao dịch của PhoStore và thỏa thuận sử dụng của nhà cung cấp phần mềm
                gốc.
              </li>
              <li>
                Không sao chép, chia sẻ trái phép, kinh doanh lại không được phép hoặc sử dụng sản
                phẩm số, dịch vụ vào hành vi vi phạm pháp luật nước Cộng hòa Xã hội Chủ nghĩa Việt
                Nam.
              </li>
            </ul>
          </div>
        </section>

        {/* 4. Trình tự giao kết hợp đồng */}
        <section id="giao-ket-hop-dong" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Trình tự đặt hàng và xác nhận giao dịch điện tử
          </h2>
          <ol className="list-decimal pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Chọn sản phẩm/dịch vụ:</strong> Người mua xem chi tiết mô tả kỹ thuật, giá
              niêm yết, thời hạn bảo hành và thêm vào giỏ hàng hoặc nhấn &ldquo;Mua ngay&rdquo;.
            </li>
            <li>
              <strong>Kiểm tra và xác nhận đơn hàng:</strong> Tại trang Thanh toán, người mua kiểm
              tra tên sản phẩm, số lượng, đơn giá, mã giảm giá (nếu có), tổng tiền thanh toán và lựa
              chọn phương thức thanh toán.
            </li>
            <li>
              <strong>Thanh toán:</strong> Người mua thanh toán qua mã VietQR (cổng payOS) hoặc xác
              nhận khấu trừ Số dư ví trả trước nội bộ.
            </li>
            <li>
              <strong>Xác nhận giao dịch &amp; bàn giao:</strong> Hệ thống tự động ghi nhận thanh
              toán thành công, xác lập giao dịch và bàn giao sản phẩm số/dịch vụ tại trang chi tiết
              đơn hàng trong{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng &amp; Bản quyền
              </Link>
              .
            </li>
          </ol>
        </section>

        {/* 5. Sở hữu trí tuệ */}
        <section id="so-huu-tri-tue" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Quyền sở hữu trí tuệ &amp; Phạm vi sử dụng sản phẩm số
          </h2>
          <p>
            Toàn bộ nội dung giao diện, nhãn hiệu, mã nguồn website thuộc quyền quản lý hợp pháp của
            chủ quản PhoStore. Quyền sở hữu trí tuệ đối với các phần mềm, tài khoản dịch vụ thuộc về
            nhà phát triển gốc tương ứng. Người mua được cấp quyền sử dụng hợp pháp trong đúng phạm
            vi và thời hạn gói sản phẩm đã thanh toán.
          </p>
        </section>

        {/* 6. Hiệu lực và điều chỉnh */}
        <section id="hieu-luc-dieu-chinh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            6. Hiệu lực và điều chỉnh quy định
          </h2>
          <p>
            Quy định này có hiệu lực kể từ ngày công bố công khai trên nền tảng PhoStore. Khi có
            thay đổi để phù hợp quy định pháp luật hoặc thực tế vận hành, PhoStore sẽ cập nhật công
            khai bản sửa đổi cùng ngày cập nhật trên website trước khi áp dụng cho các giao dịch mới.
          </p>
          <p>
            Các điều kiện hoặc hạn chế cụ thể trong việc cung cấp hàng hóa, dịch vụ được quy định
            riêng tại{' '}
            <Link href="/policies/conditions" className="text-brand-700 font-semibold hover:underline">
              Các điều kiện hoặc hạn chế trong việc cung cấp hàng hóa hoặc dịch vụ
            </Link>
            .
          </p>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
