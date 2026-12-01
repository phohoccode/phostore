import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách giá | PhoStore',
  description:
    'Quy định về đồng tiền niêm yết (VND), nghĩa vụ thuế, phí giao dịch, nguyên tắc chốt giá và áp dụng mã giảm giá tại website thương mại điện tử PhoStore.',
};

const TOC = [
  { id: 'don-vi-tien-te', title: '1. Đơn vị tiền tệ & Niêm yết giá công khai' },
  { id: 'thue-va-phu-phi', title: '2. Tình trạng thuế & Các khoản phí phát sinh' },
  { id: 'thay-doi-va-chot-gia', title: '3. Nguyên tắc thay đổi & Thời điểm chốt giá' },
  { id: 'ma-giam-gia', title: '4. Quy tắc áp dụng mã giảm giá & Khuyến mại' },
  { id: 'doi-soat-chenh-lech', title: '5. Xử lý chênh lệch giá & Liên hệ hỗ trợ' },
];

export default function PricingPolicyPage() {
  return (
    <PolicyLayout
      badge="Minh bạch giá bán"
      title="Chính sách giá"
      description="Quy định công khai về đơn vị tiền tệ niêm yết, thuế, phí giao dịch, nguyên tắc chốt giá đơn hàng và áp dụng mã giảm giá tại PhoStore."
      lastUpdated="01/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="don-vi-tien-te" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Đơn vị tiền tệ & Niêm yết giá công khai
          </h2>
          <p>
            Toàn bộ hàng hóa số, gói bản quyền phần mềm và dịch vụ trên website PhoStore (và kênh
            Telegram Bot đồng bộ) được niêm yết thống nhất bằng <strong>Đồng Việt Nam (VND)</strong>.
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              Giá bán lẻ cho từng gói sản phẩm được hiển thị công khai, rõ ràng ngay tại danh mục sản
              phẩm và trang chi tiết sản phẩm trước khi khách hàng nhấn đặt mua.
            </li>
            <li>
              Không áp dụng hình thức định giá ẩn hoặc thu thêm phụ phí ngoài tổng số tiền hiển thị
              tại bước xác nhận thanh toán.
            </li>
          </ul>
        </section>

        {/* Section 2 */}
        <section id="thue-va-phu-phi" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Tình trạng thuế & Các khoản phí phát sinh
          </h2>
          <div className="rounded-none border-l-2 border-emerald-500 bg-emerald-50/60 p-4 space-y-1.5">
            <span className="font-bold text-emerald-950 block">Tổng chi phí minh bạch tại Checkout:</span>
            <p className="text-xs text-emerald-900 leading-relaxed">
              Giá niêm yết là giá bán cuối cùng áp dụng cho khách hàng cá nhân/tiêu dùng trên nền
              tảng. <strong>Phí xử lý giao dịch thanh toán: 0 ₫</strong> và{' '}
              <strong>Phí giao hàng/bàn giao sản phẩm số trực tuyến: 0 ₫</strong>.
            </p>
          </div>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Thuế giá trị gia tăng (VAT) & nghĩa vụ thuế:</strong> Giá niêm yết trên website
              đã bao gồm các nghĩa vụ thuế theo phương pháp kê khai/nộp thuế hiện hành của chủ thể
              vận hành (trừ trường hợp khách hàng doanh nghiệp có thỏa thuận xuất hóa đơn giá trị gia
              tăng riêng theo quy định). Trường hợp sản phẩm có thay đổi cơ chế thuế theo quy định
              nhà nước, PhoStore sẽ thông báo rõ tại trang thanh toán trước khi xác nhận đơn.
            </li>
            <li>
              <strong>Phí chuyển khoản ngân hàng (nếu có):</strong> PhoStore không thu phụ phí thanh
              toán qua VietQR hay Số dư ví. Mọi loại phí chuyển tiền nội địa/liên ngân hàng (nếu
              ngân hàng của người mua áp dụng) do ngân hàng phát hành thẻ/tài khoản quy định.
            </li>
          </ul>
        </section>

        {/* Section 3 */}
        <section id="thay-doi-va-chot-gia" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Nguyên tắc thay đổi & Thời điểm chốt giá
          </h2>
          <p>
            Do đặc thù tài nguyên số và bản quyền phần mềm phụ thuộc vào biến động chi phí từ nhà
            cung cấp gốc và tỷ giá quốc tế, giá niêm yết trên website có thể được cập nhật theo thời
            gian thực:
          </p>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Kiểm tra giá trước khi thanh toán:</strong> Tại bước tạo đơn hàng ở trang{' '}
              <Link href="/checkout" className="text-brand-700 font-semibold hover:underline">
                Thanh toán
              </Link>
              , hệ thống tự động đối chiếu đơn giá mới nhất từ máy chủ. Nếu đơn giá vừa thay đổi so
              với thời điểm khách hàng thêm vào giỏ, màn hình sẽ hiển thị cảnh báo rõ đơn giá cũ và
              đơn giá mới để khách hàng chủ động xác nhận lại trước khi tạo mã thanh toán.
            </li>
            <li>
              <strong>Thời điểm chốt giá cố định:</strong> Ngay khi khách hàng nhấn{' '}
              <em>&ldquo;Tạo mã thanh toán VietQR&rdquo;</em> hoặc xác nhận trừ{' '}
              <em>&ldquo;Số dư ví&rdquo;</em>, tổng số tiền đơn hàng được khóa cố định trong suốt
              thời hạn hiệu lực của phiên giao dịch (15 phút đối với mã VietQR).
            </li>
            <li>
              <strong>Đơn hàng hết hạn hoặc giá biến động bất thường:</strong> Nếu mã VietQR hết
              hạn mà khách hàng chưa thanh toán, hoặc hệ thống phát hiện chênh lệch giá đầu vào vượt
              ngưỡng an toàn trước khi chốt đơn, giao dịch sẽ tạm dừng để bảo vệ quyền lợi hai bên.
            </li>
          </ol>
        </section>

        {/* Section 4 */}
        <section id="ma-giam-gia" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Quy tắc áp dụng mã giảm giá & Khuyến mại
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              Khách hàng có thể nhập mã giảm giá hợp lệ tại bước thanh toán để được khấu trừ trực
              tiếp trên tổng giá trị đơn hàng (giá tạm tính, mức giảm và số tiền thực trả cuối cùng
              được hiển thị minh bạch trước khi xác nhận).
            </li>
            <li>
              Mỗi mã giảm giá tuân thủ điều kiện cụ thể về thời gian hiệu lực, nhóm sản phẩm áp dụng,
              giá trị đơn hàng tối thiểu và giới hạn lượt sử dụng. Mỗi đơn hàng áp dụng tối đa 01 mã
              giảm giá và không quy đổi thành tiền mặt.
            </li>
          </ul>
        </section>

        {/* Section 5 */}
        <section id="doi-soat-chenh-lech" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Xử lý chênh lệch giá & Liên hệ hỗ trợ
          </h2>
          <p>
            Trường hợp khách hàng chuyển khoản sai số tiền so với mã đơn đã chốt hoặc có thắc mắc về
            hiển thị giá, khuyến mại, vui lòng liên hệ ngay bộ phận hỗ trợ qua các kênh chính thức
            bên dưới kèm mã đơn hàng để được đối soát và xử lý theo{' '}
            <Link href="/policies/refund" className="text-brand-700 font-semibold hover:underline">
              Chính sách hoàn tiền
            </Link>
            .
          </p>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
