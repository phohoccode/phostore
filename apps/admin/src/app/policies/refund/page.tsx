import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';

export const metadata: Metadata = {
  title: 'Chính sách đổi trả & hoàn tiền | PhoStore',
  description:
    'Quy định chi tiết về điều kiện đổi mới, chính sách bảo vệ người tiêu dùng và thủ tục hoàn tiền cho các giao dịch sản phẩm số tại PhoStore.',
};

const TOC = [
  { id: 'nguyen-tac-san-pham-so', title: '1. Nguyên tắc đổi trả đối với sản phẩm số' },
  { id: 'dieu-kien-hoan-tien', title: '2. Các trường hợp được chấp nhận hoàn tiền hoặc đổi mới' },
  { id: 'truong-hop-tu-choi', title: '3. Các trường hợp không áp dụng hoàn tiền' },
  { id: 'quy-trinh-hoan-tien', title: '4. Quy trình & Phương thức hoàn trả tiền' },
  { id: 'thoi-gian-xu-ly', title: '5. Thời gian tiếp nhận và xử lý đối soát' },
];

export default function RefundPolicyPage() {
  return (
    <PolicyLayout
      badge="Bảo vệ quyền lợi người mua"
      title="Chính sách đổi trả & hoàn tiền"
      description="Quy định minh bạch về điều kiện đổi trả, bảo hành thay thế và quy trình hoàn tiền cho sản phẩm số tại PhoStore."
      lastUpdated="15/11/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="nguyen-tac-san-pham-so" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Nguyên tắc đổi trả đối với sản phẩm số
          </h2>
          <p>
            Do đặc thù kỹ thuật của <strong>sản phẩm số, bản quyền điện tử và tài nguyên lập trình</strong>,
            sau khi khách hàng đã tiếp nhận thông tin bản quyền hoặc tải thành công gói tệp tin về thiết bị cá nhân,
            sản phẩm có tính chất không thể thu hồi hoặc hoàn nguyên trạng thái chưa sử dụng như các mặt hàng vật lý thông thường.
          </p>
          <p>
            Vì vậy, chính sách đổi trả và hoàn tiền tại PhoStore được xây dựng nhằm đảm bảo sự công bằng, minh bạch giữa lợi ích
            của người tiêu dùng và tính chất đặc thù của hàng hóa số theo quy định của pháp luật thương mại điện tử.
          </p>
        </section>

        {/* Section 2 */}
        <section id="dieu-kien-hoan-tien" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Các trường hợp được chấp nhận hoàn tiền hoặc đổi mới
          </h2>
          <p>Khách hàng được quyền yêu cầu đổi mới sản phẩm tương đương hoặc hoàn lại 100% số tiền đã thanh toán trong các trường hợp sau:</p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Hết hàng sau khi đã thanh toán thành công:</strong> Khách hàng đã thanh toán qua VietQR nhưng hệ thống kho nhà cung cấp bị gián đoạn và không thể tiếp tục cấp phát gói sản phẩm trong vòng 24 giờ.
            </li>
            <li>
              <strong>Sản phẩm sai khác hoàn toàn so với mô tả:</strong> Gói sản phẩm số bàn giao không đúng với thông số, phiên bản hoặc tính năng công bố trên trang chi tiết sản phẩm tại website PhoStore.
            </li>
            <li>
              <strong>Lỗi xác thực ngay từ thời điểm bàn giao:</strong> Tài khoản hoặc mã kích hoạt bị lỗi (ví dụ: không đăng nhập được, mã kích hoạt không hợp lệ) ngay trong thời gian kiểm tra ban đầu và bộ phận hỗ trợ PhoStore không thể khắc phục hoặc cung cấp mã thay thế trong vòng 24 giờ kể từ khi tiếp nhận phản ánh.
            </li>
          </ul>
        </section>

        {/* Section 3 */}
        <section id="truong-hop-tu-choi" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Các trường hợp không áp dụng hoàn tiền
          </h2>
          <p>PhoStore bảo lưu quyền từ chối yêu cầu đổi trả hoặc hoàn tiền trong các trường hợp sau:</p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Thay đổi nhu cầu cá nhân:</strong> Khách hàng tự ý thay đổi ý định, mua nhầm phiên bản do không đọc kỹ mô tả sản phẩm sau khi đơn hàng đã được cấp phát thông tin bản quyền thành công.
            </li>
            <li>
              <strong>Vi phạm quy định của nhà cung cấp gốc:</strong> Khách hàng sử dụng tài khoản/bản quyền vi phạm điều khoản của bên thứ ba (ví dụ: dùng chung nhiều IP trái phép, lạm dụng quota dẫn đến bị khóa, vi phạm chính sách của OpenAI/Microsoft/nhà phát triển).
            </li>
            <li>
              <strong>Quá thời hạn bảo hành:</strong> Yêu cầu được gửi sau khi đã hết thời hạn bảo hành niêm yết của từng gói sản phẩm.
            </li>
          </ul>
        </section>

        {/* Section 4 */}
        <section id="quy-trinh-hoan-tien" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Quy trình & Phương thức hoàn trả tiền
          </h2>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Bước 1 - Gửi yêu cầu:</strong> Khách hàng liên hệ với kênh hỗ trợ Telegram chính thức{' '}
              <a
                href="https://t.me/phohoccode"
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 font-semibold hover:underline"
              >
                @phohoccode
              </a>{' '}
              kèm theo mã đơn hàng (#SS...) và mô tả chi tiết lỗi phát sinh.
            </li>
            <li>
              <strong>Bước 2 - Đối soát kỹ thuật:</strong> Kỹ thuật viên kiểm tra nhật ký đơn hàng và kiểm tra tính hợp lệ của lỗi trên hệ thống trong vòng tối đa 24 giờ làm việc.
            </li>
            <li>
              <strong>Bước 3 - Xác nhận phương án:</strong> Nếu xác nhận đủ điều kiện hoàn tiền, nhân viên hỗ trợ sẽ yêu cầu khách hàng cung cấp số tài khoản ngân hàng thụ hưởng (chính chủ người thanh toán).
            </li>
            <li>
              <strong>Bước 4 - Chuyển khoản hoàn tiền:</strong> PhoStore thực hiện lệnh chuyển khoản hoàn trả 100% số tiền đơn hàng qua chuyển khoản liên ngân hàng và gửi ảnh chụp biên lai giao dịch thành công cho khách hàng.
            </li>
          </ol>
        </section>

        {/* Section 5 */}
        <section id="thoi-gian-xu-ly" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Thời gian tiếp nhận và xử lý đối soát
          </h2>
          <p>
            Mọi yêu cầu hoàn tiền hợp lệ sẽ được tiếp nhận và xử lý chuyển khoản hoàn tất trong vòng{' '}
            <strong>24 đến 48 giờ làm việc</strong> kể từ thời điểm khách hàng cung cấp đầy đủ thông tin tài khoản ngân hàng nhận tiền.
          </p>
          <p>
            Chi tiết về quyền lợi hỗ trợ kỹ thuật trong suốt quá trình sử dụng, Quý khách vui lòng xem thêm tại{' '}
            <Link href="/policies/warranty" className="text-brand-700 font-semibold hover:underline">
              Chính sách bảo hành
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
