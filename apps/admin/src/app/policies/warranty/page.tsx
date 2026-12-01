import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách bảo hành & hỗ trợ kỹ thuật | PhoStore',
  description:
    'Cam kết bảo hành, hỗ trợ kỹ thuật và quy trình xử lý lỗi cho các gói tài nguyên bản quyền số tại PhoStore.',
};

const TOC = [
  { id: 'nguyen-tac-bao-hanh', title: '1. Nguyên tắc bảo hành sản phẩm số' },
  { id: 'thoi-han-bao-hanh', title: '2. Thời hạn bảo hành của từng sản phẩm' },
  { id: 'pham-vi-bao-hanh', title: '3. Phạm vi bảo hành hợp lệ' },
  { id: 'truong-hop-tu-choi-bao-hanh', title: '4. Các trường hợp từ chối bảo hành' },
  { id: 'quy-trinh-yeu-cau', title: '5. Quy trình tiếp nhận yêu cầu bảo hành' },
];

export default function WarrantyPolicyPage() {
  return (
    <PolicyLayout
      badge="Cam kết chất lượng"
      title="Chính sách bảo hành & hỗ trợ kỹ thuật"
      description="Quy định về thời hạn, điều kiện áp dụng, chấm dứt bảo hành và quy trình hỗ trợ kỹ thuật cho các gói sản phẩm số tại PhoStore."
      lastUpdated="01/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="nguyen-tac-bao-hanh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Nguyên tắc bảo hành sản phẩm số
          </h2>
          <p>
            PhoStore cam kết tất cả các sản phẩm số, công cụ lập trình và tài nguyên bản quyền được phân phối trên website
            đều được kích hoạt từ nguồn chính thống, đảm bảo khả năng sử dụng theo đúng mô tả kỹ thuật công bố.
          </p>
          <p>
            Bảo hành tại PhoStore được thực hiện dưới hình thức <strong>hỗ trợ khắc phục sự cố kỹ thuật, cấp lại thông tin truy cập hoặc đổi mới tài nguyên tương đương</strong> trong suốt thời gian cam kết của gói dịch vụ.
          </p>
        </section>

        {/* Section 2 */}
        <section id="thoi-han-bao-hanh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Thời hạn bảo hành của từng sản phẩm
          </h2>
          <p>
            Thời hạn bảo hành bắt đầu được tính từ thời điểm đơn hàng chuyển sang trạng thái <strong>&ldquo;Đã giao hàng&rdquo;</strong> (bàn giao thành công).
          </p>
          <div className="rounded-none border border-slate-200 bg-slate-50/70 p-4 space-y-2">
            <span className="font-semibold text-slate-800 block text-xs uppercase tracking-wider">
              Tra cứu thời hạn bảo hành cụ thể:
            </span>
            <p className="text-xs text-slate-600 leading-relaxed">
              Mỗi sản phẩm có thời hạn bảo hành riêng biệt (ví dụ: bảo hành xác thực 2 giờ, 24 giờ, 30 ngày hoặc theo chu kỳ gói tài khoản).
              Thời hạn bảo hành và phạm vi cam kết chi tiết được hiển thị rõ ràng tại mục{' '}
              <strong>&ldquo;Chính sách bảo hành&rdquo;</strong> trên trang chi tiết sản phẩm và được ghi nhận cố định tại giao diện đơn hàng của Quý khách.
            </p>
          </div>
        </section>

        {/* Section 3 */}
        <section id="pham-vi-bao-hanh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Phạm vi bảo hành hợp lệ
          </h2>
          <p>PhoStore tiếp nhận bảo hành đối với các trường hợp lỗi phát sinh từ phía hệ thống cung ứng hoặc nhà cung cấp gốc:</p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>Tài khoản bị lỗi xác thực, lỗi đăng nhập ban đầu không do khách hàng đổi thông tin.</li>
            <li>Mã kích hoạt phần mềm báo lỗi không hợp lệ hoặc đã qua sử dụng trước khi bàn giao.</li>
            <li>Tệp .ZIP tải về bị lỗi, không thể giải nén được.</li>
            <li>Mất quyền truy cập các tính năng thuộc gói bản quyền trong thời hạn bảo hành cam kết.</li>
          </ul>
        </section>

        {/* Section 4 */}
        <section id="truong-hop-tu-choi-bao-hanh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Các trường hợp từ chối bảo hành
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>Khách hàng tự ý thay đổi thông tin định danh của tài khoản (email phục hồi, mật khẩu nếu là tài khoản chia sẻ) dẫn đến mất quyền truy cập.</li>
            <li>Khách hàng vi phạm điều khoản của nhà cung cấp dịch vụ gốc dẫn đến việc bị khóa tài khoản hoặc hủy tư cách thành viên.</li>
            <li>Sản phẩm đã hết thời gian sử dụng hạn mức (quota) hoặc hết thời gian gói bảo hành niêm yết.</li>
            <li>Sử dụng tài nguyên vào các mục đích bị cấm hoặc phát tán hành vi vi phạm pháp luật.</li>
          </ul>
        </section>

        {/* Section 5 */}
        <section id="quy-trinh-yeu-cau" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Quy trình tiếp nhận yêu cầu bảo hành
          </h2>
          <p>Khi gặp sự cố kỹ thuật trong thời hạn bảo hành, Quý khách vui lòng thực hiện theo các bước sau:</p>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              Sao chép <strong>Mã đơn hàng</strong> tại trang{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng & Bản quyền
              </Link>{' '}
              (hoặc chụp ảnh màn hình thông báo lỗi).
            </li>
            <li>
              Gửi thông tin tới bộ phận kỹ thuật PhoStore qua Email, Hotline hoặc Telegram:{' '}
              <a
                href="https://t.me/phohoccode"
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 font-semibold hover:underline"
              >
                @phohoccode
              </a>
              .
            </li>
            <li>
              Kỹ thuật viên sẽ kiểm tra trạng thái và tiến hành khắc phục sự cố, cấp mã thay thế
              hoặc chuyển sang quy trình hoàn tiền nếu không thể khắc phục trong vòng tối đa 24 giờ
              (chi tiết xem tại{' '}
              <Link href="/policies/refund" className="text-brand-700 font-semibold hover:underline">
                Chính sách đổi trả &amp; hoàn tiền
              </Link>
              ).
            </li>
          </ol>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
