import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';

export const metadata: Metadata = {
  title: 'Phương thức tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại | PhoStore',
  description:
    'Kênh liên hệ trực tuyến, trình tự thủ tục, thời hạn phản hồi/giải quyết và công cụ theo dõi tiến độ khiếu nại theo Điều 7 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'kenh-tiep-nhan', title: '1. Các kênh tiếp nhận phản ánh, yêu cầu, khiếu nại trực tuyến' },
  { id: 'trinh-tu-thu-tuc', title: '2. Trình tự, thủ tục giải quyết phản ánh, yêu cầu, khiếu nại' },
  { id: 'thoi-han-giai-quyet', title: '3. Thời hạn phản hồi và thời hạn giải quyết' },
  { id: 'cong-cu-ho-tro', title: '4. Công cụ kỹ thuật hỗ trợ theo dõi tiến độ xử lý' },
  { id: 'tham-quyen-tai-phan', title: '5. Nguyên tắc giải quyết tranh chấp & Cơ quan có thẩm quyền' },
];

export default function ComplaintsPage() {
  return (
    <PolicyLayout
      badge="Điều 7 • Nghị định 248/2026/NĐ-CP"
      title="Phương thức tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại"
      description="Quy định công khai về các kênh liên hệ trực tuyến, trình tự xử lý, thời hạn phản hồi/giải quyết và công cụ theo dõi tiến độ khiếu nại của người mua tại PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Quy định này được xây dựng và công bố theo <strong>Điều 7 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong>{' '}
          nhằm bảo đảm mọi phản ánh, yêu cầu, khiếu nại của người mua trên nền tảng PhoStore được
          tiếp nhận liên tục, xử lý minh bạch, đúng thời hạn và hoàn toàn miễn phí.
        </p>

        {/* 1. Kênh tiếp nhận */}
        <section id="kenh-tiep-nhan" className="space-y-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Các kênh tiếp nhận phản ánh, yêu cầu, khiếu nại trực tuyến
          </h2>
          <p>
            PhoStore thiết lập và duy trì hoạt động liên tục các kênh tiếp nhận trực tuyến chính thức
            dưới đây (người mua có thể gửi yêu cầu <strong>ngay cả khi không đăng nhập tài khoản</strong>):
          </p>

          <LegalEntityCard
            title="Đầu mối tiếp nhận phản ánh, yêu cầu, khiếu nại chính thức"
            description="Quý khách vui lòng cung cấp kèm Mã đơn hàng (#SS...), địa chỉ email/tài khoản đặt mua và bằng chứng liên quan (ảnh chụp màn hình lỗi, biên lai chuyển khoản nếu có):"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="rounded-none border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <span className="font-bold text-slate-900 block text-xs uppercase tracking-wider">
                Kênh liên hệ trực tuyến hoạt động liên tục:
              </span>
              <p className="text-xs text-slate-600 leading-relaxed">
                Gửi tin nhắn trực tiếp qua Telegram{' '}
                <a
                  href="https://t.me/phohoccode"
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-700 font-semibold hover:underline"
                >
                  @phohoccode
                </a>
                , Email, Số điện thoại hoặc các kênh mạng xã hội chính thức bên dưới. Tiếp nhận yêu
                cầu 24/7; hỗ trợ trực tiếp từ 08:00–22:00 hàng ngày (kể cả Thứ 7, Chủ nhật).
              </p>
              <SupportContactLinks showTelegram={false} showLabels={true} size="sm" />
            </div>

            <div className="rounded-none border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <span className="font-bold text-slate-900 block text-xs uppercase tracking-wider">
                Kênh gửi yêu cầu trực tiếp trên đơn hàng:
              </span>
              <p className="text-xs text-slate-600 leading-relaxed">
                Người mua đã đăng nhập có thể mở trực tiếp đơn hàng tại trang{' '}
                <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                  Đơn hàng &amp; Bản quyền
                </Link>{' '}
                (hoặc qua Telegram Bot đã liên kết) để gửi yêu cầu hỗ trợ, bảo hành hoặc yêu cầu
                hoàn tiền gắn liền với mã đơn hàng.
              </p>
            </div>
          </div>
        </section>

        {/* 2. Trình tự, thủ tục */}
        <section id="trinh-tu-thu-tuc" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Trình tự, thủ tục giải quyết phản ánh, yêu cầu, khiếu nại
          </h2>
          <ol className="list-decimal pl-5 space-y-3 text-slate-600">
            <li>
              <strong>Bước 1 – Gửi và tiếp nhận yêu cầu:</strong> Người mua gửi phản ánh, yêu cầu
              hoặc khiếu nại qua một trong các kênh tại Mục 1 kèm mã đơn hàng, mô tả sự cố và yêu
              cầu cụ thể (hỗ trợ kỹ thuật, đổi mới, chấm dứt dịch vụ hoặc hoàn tiền). PhoStore xác
              nhận đã tiếp nhận và cấp mã/nhật ký theo dõi xử lý.
            </li>
            <li>
              <strong>Bước 2 – Xác minh và đối soát kỹ thuật:</strong> Bộ phận kỹ thuật của PhoStore
              kiểm tra nhật ký hệ thống, dữ liệu đối soát thanh toán từ cổng payOS, trạng thái Số dư
              ví nội bộ và lịch sử cấp phát sản phẩm số/dịch vụ để xác định chính xác nguyên nhân.
            </li>
            <li>
              <strong>Bước 3 – Thông báo kết quả xác minh và phương án xử lý:</strong>
              <ul className="list-disc pl-5 pt-1 space-y-1 text-slate-600">
                <li>
                  Nếu lỗi thuộc hệ thống PhoStore hoặc nguồn cung ứng: Thực hiện khắc phục kỹ thuật,
                  cấp thay thế sản phẩm/dịch vụ tương đương hoặc hoàn trả 100% giá trị hợp lệ theo{' '}
                  <Link href="/policies/refund" className="text-brand-700 font-semibold hover:underline">
                    Chính sách đổi trả &amp; hoàn tiền
                  </Link>{' '}
                  hoặc{' '}
                  <Link
                    href="/policies/service-termination"
                    className="text-brand-700 font-semibold hover:underline"
                  >
                    Chính sách chấm dứt dịch vụ &amp; hoàn tiền
                  </Link>
                  .
                </li>
                <li>
                  Nếu lỗi phát sinh do thao tác cài đặt hoặc cấu hình của người mua: Kỹ thuật viên
                  hướng dẫn chi tiết từng bước để khắc phục.
                </li>
              </ul>
            </li>
            <li>
              <strong>Bước 4 – Hoàn tất và đóng hồ sơ khiếu nại:</strong> Sau khi thực hiện xong
              phương án xử lý (cấp lại sản phẩm, hoàn tiền kèm chứng từ chuyển khoản/cập nhật số dư)
              và xác nhận với người mua, trạng thái yêu cầu được cập nhật hoàn tất trên hệ thống.
            </li>
          </ol>
        </section>

        {/* 3. Thời hạn phản hồi và giải quyết */}
        <section id="thoi-han-giai-quyet" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Thời hạn phản hồi và thời hạn giải quyết
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Thời hạn phản hồi xác nhận tiếp nhận ban đầu:</strong> Thông thường trong vòng{' '}
              <strong>15 – 30 phút</strong> (trong khung giờ hỗ trợ 08:00–22:00) và{' '}
              <strong>không quá 24 giờ làm việc</strong> kể từ thời điểm nhận đầy đủ thông tin.
            </li>
            <li>
              <strong>Thời hạn giải quyết khiếu nại về bàn giao, chất lượng sản phẩm/dịch vụ số:</strong>{' '}
              Trong vòng tối đa <strong>24 giờ</strong> kể từ khi tiếp nhận thông tin hợp lệ.
            </li>
            <li>
              <strong>Thời hạn giải quyết khiếu nại về đổi trả, hoàn tiền hoặc đối soát thanh toán liên ngân hàng:</strong>{' '}
              Từ <strong>24 đến 48 giờ làm việc</strong> và tối đa không quá{' '}
              <strong>03 ngày làm việc</strong> đối với trường hợp cần đối soát với cổng thanh toán
              payOS, ngân hàng hoặc nhà cung cấp quốc tế.
            </li>
          </ul>
        </section>

        {/* 4. Công cụ theo dõi tiến độ */}
        <section id="cong-cu-ho-tro" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Công cụ kỹ thuật hỗ trợ theo dõi tiến độ xử lý
          </h2>
          <p>
            PhoStore cung cấp các công cụ kỹ thuật giúp người mua chủ động theo dõi minh bạch trạng
            thái đơn hàng và tiến độ giải quyết yêu cầu/khiếu nại:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Trang tra cứu đơn hàng &amp; trạng thái hoàn tiền:</strong> Tại{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng &amp; Bản quyền
              </Link>
              , người mua theo dõi trực tiếp từng mốc trạng thái (Chờ thanh toán, Đang xử lý, Đã bàn
              giao, Đang chờ đối soát hoàn tiền, Đã hoàn tiền).
            </li>
            <li>
              <strong>Lịch sử giao dịch Số dư ví:</strong> Tại{' '}
              <Link href="/account/wallet" className="text-brand-700 font-semibold hover:underline">
                Ví của tôi
              </Link>
              , mọi biến động nạp tiền, thanh toán và hoàn tiền đều ghi nhận chi tiết theo thời gian
              thực kèm mã tham chiếu.
            </li>
            <li>
              <strong>Thông báo tự động qua Telegram Bot &amp; Email:</strong> Cập nhật kết quả xử
              lý và ảnh chụp biên lai đối soát (nếu phát sinh hoàn tiền qua chuyển khoản ngân hàng).
            </li>
          </ul>
        </section>

        {/* 5. Thẩm quyền giải quyết tranh chấp */}
        <section id="tham-quyen-tai-phan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Nguyên tắc giải quyết tranh chấp &amp; Cơ quan có thẩm quyền
          </h2>
          <p>
            Mọi phản ánh, tranh chấp được ưu tiên giải quyết bằng hình thức thương lượng, hòa giải
            trên tinh thần tôn trọng quyền lợi hợp pháp của người tiêu dùng. Trường hợp hai bên không
            đạt được thỏa thuận, người mua có quyền yêu cầu cơ quan quản lý nhà nước có thẩm quyền
            về bảo vệ quyền lợi người tiêu dùng hoặc Tòa án nhân dân có thẩm quyền tại Việt Nam giải
            quyết theo quy định pháp luật.
          </p>
        </section>
      </div>
    </PolicyLayout>
  );
}
