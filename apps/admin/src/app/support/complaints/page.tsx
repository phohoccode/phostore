import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';

export const metadata: Metadata = {
  title: 'Quy trình giải quyết tranh chấp & khiếu nại | PhoStore',
  description:
    'Cơ chế tiếp nhận, quy trình xử lý và giải quyết khiếu nại của người tiêu dùng trên website thương mại điện tử PhoStore.',
};

const TOC = [
  { id: 'nguyen-tac-giai-quyet', title: '1. Nguyên tắc giải quyết tranh chấp & khiếu nại' },
  { id: 'kenh-tiep-nhan', title: '2. Các kênh chính thức tiếp nhận khiếu nại' },
  { id: 'trinh-tu-xu-ly', title: '3. Trình tự 4 bước giải quyết khiếu nại' },
  { id: 'thoi-han-giai-quyet', title: '4. Thời hạn xử lý & Phản hồi' },
  { id: 'tham-quyen-tai-phan', title: '5. Thẩm quyền phán quyết & Cơ quan giải quyết' },
];

export default function ComplaintsPage() {
  return (
    <PolicyLayout
      badge="Hỗ trợ & Bảo vệ người tiêu dùng"
      title="Quy trình giải quyết khiếu nại"
      description="Cơ chế tiếp nhận phản ánh, quy trình đối soát minh bạch và giải quyết tranh chấp phát sinh giữa PhoStore và khách hàng."
      lastUpdated="01/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="nguyen-tac-giai-quyet" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Nguyên tắc giải quyết tranh chấp & khiếu nại
          </h2>
          <p>
            PhoStore luôn coi trọng sự hài lòng và trải nghiệm của khách hàng. Chúng tôi cam kết giải quyết mọi khiếu nại,
            tranh chấp trên tinh thần <strong>hợp tác, tôn trọng quyền lợi chính đáng của người tiêu dùng và tuân thủ pháp luật</strong>:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>Ưu tiên phương thức thương lượng, hòa giải nhằm đem lại giải pháp thỏa đáng nhất cho khách hàng.</li>
            <li>Minh bạch mọi dữ liệu kỹ thuật, lịch sử đối soát thanh toán và trạng thái bàn giao tài nguyên.</li>
            <li>Bảo mật thông tin khiếu nại và không phát sinh bất kỳ khoản phí nào từ phía người khiếu nại.</li>
          </ul>
        </section>

        {/* Section 2 */}
        <section id="kenh-tiep-nhan" className="space-y-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Các kênh chính thức tiếp nhận khiếu nại
          </h2>
          <p>
            Khách hàng có thể gửi phản ánh, yêu cầu hỗ trợ hoặc khiếu nại thông qua đầy đủ các kênh
            chính thức dưới đây (<strong>kể cả khi chưa đăng nhập tài khoản</strong>):
          </p>

          <LegalEntityCard
            title="Đầu mối tiếp nhận phản ánh & khiếu nại"
            description="Quý khách gửi kèm Mã đơn hàng (#SS...), email/tài khoản đặt mua và ảnh chụp màn hình/biên lai (nếu có) qua Email, Hotline, Địa chỉ liên hệ hoặc Telegram:"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="rounded-none border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <span className="font-bold text-slate-900 block text-xs uppercase tracking-wider">
                Kênh trực tuyến (không cần đăng nhập):
              </span>
              <p className="text-xs text-slate-600">
                Gửi tin nhắn trực tiếp qua Telegram{' '}
                <a
                  href="https://t.me/phohoccode"
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-700 font-semibold hover:underline"
                >
                  @phohoccode
                </a>
                , Facebook, Zalo hoặc Email/Hotline chính thức. Thời gian phản hồi thông thường
                trong vòng 15 - 30 phút (khung giờ hỗ trợ trực tiếp 08:00–22:00 hàng ngày).
              </p>
              <SupportContactLinks showTelegram={false} showLabels={true} size="sm" />
            </div>

            <div className="rounded-none border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <span className="font-bold text-slate-900 block text-xs uppercase tracking-wider">
                Khu vực quản trị đơn hàng (đã đăng nhập):
              </span>
              <p className="text-xs text-slate-600">
                Tra cứu trạng thái và gửi yêu cầu xử lý trực tiếp theo từng đơn hàng tại trang{' '}
                <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                  Đơn hàng &amp; Bản quyền
                </Link>{' '}
                hoặc qua Telegram Bot.
              </p>
            </div>
          </div>
        </section>

        {/* Section 3 */}
        <section id="trinh-tu-xu-ly" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Trình tự 4 bước giải quyết khiếu nại
          </h2>
          <ol className="list-decimal pl-5 space-y-3 text-slate-600">
            <li>
              <strong>Bước 1 - Tiếp nhận thông tin:</strong> Khách hàng cung cấp Mã đơn hàng, hình ảnh hoặc video mô tả lỗi và yêu cầu giải quyết cụ thể (đổi mới, sửa lỗi hoặc hoàn tiền).
            </li>
            <li>
              <strong>Bước 2 - Xác minh & Kiểm tra kỹ thuật:</strong> Bộ phận kỹ thuật đối soát nhật ký giao dịch, kiểm tra trạng thái thanh toán từ payOS và tình trạng cấp phát của nhà cung cấp để xác định nguyên nhân sự cố.
            </li>
            <li>
              <strong>Bước 3 - Đề xuất giải pháp:</strong>
              <ul className="list-disc pl-5 pt-1 space-y-1 text-slate-600">
                <li>Nếu lỗi do hệ thống PhoStore hoặc nhà cung cấp: Cấp lại sản phẩm mới hoặc hoàn lại 100% tiền theo{' '}
                  <Link href="/policies/refund" className="text-brand-700 font-medium hover:underline">
                    Chính sách hoàn tiền
                  </Link>.
                </li>
                <li>Nếu lỗi do thao tác khách hàng: Hướng dẫn kỹ thuật viên hỗ trợ khắc phục hoặc cấu hình lại.</li>
              </ul>
            </li>
            <li>
              <strong>Bước 4 - Xác nhận & Đóng khiếu nại:</strong> Khách hàng kiểm tra kết quả xử lý. Khi khách hàng xác nhận hài lòng hoặc phương án hoàn tiền đã hoàn tất, khiếu nại được ghi nhận hoàn thành.
            </li>
          </ol>
        </section>

        {/* Section 4 */}
        <section id="thoi-han-giai-quyet" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Thời hạn xử lý & Phản hồi
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Phản hồi ban đầu:</strong> Trong vòng tối đa <strong>24 giờ làm việc</strong> kể từ khi tiếp nhận đầy đủ thông tin khiếu nại.
            </li>
            <li>
              <strong>Thời gian giải quyết dứt điểm:</strong> Tối đa không quá <strong>03 ngày làm việc</strong> đối với các trường hợp phức tạp cần đối soát liên ngân hàng hoặc nhà cung cấp quốc tế.
            </li>
          </ul>
        </section>

        {/* Section 5 */}
        <section id="tham-quyen-tai-phan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Thẩm quyền phán quyết & Cơ quan giải quyết
          </h2>
          <p>
            Trong trường hợp tranh chấp phát sinh không thể giải quyết thông qua thương lượng, hòa giải giữa hai bên,
            vụ việc sẽ được đưa ra giải quyết tại cơ quan nhà nước có thẩm quyền hoặc Tòa án nhân dân theo quy định của pháp luật Việt Nam.
          </p>
        </section>
      </div>
    </PolicyLayout>
  );
}
