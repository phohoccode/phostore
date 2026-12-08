import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách về giá | PhoStore',
  description:
    'Quy định công khai về đơn vị tiền tệ niêm yết (VND), cấu phần giá, thuế, chi phí phát sinh, nguyên tắc chốt giá và mã giảm giá theo Điều 8 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'don-vi-tien-te', title: '1. Đơn vị tiền tệ và niêm yết giá công khai' },
  { id: 'cau-phan-gia-thue-phi', title: '2. Cấu phần giá, thuế và các khoản chi phí liên quan' },
  { id: 'thay-doi-va-chot-gia', title: '3. Nguyên tắc cập nhật giá và thời điểm chốt giá' },
  { id: 'ma-giam-gia', title: '4. Quy tắc áp dụng mã giảm giá và khuyến mại' },
  { id: 'doi-soat-chenh-lech', title: '5. Xử lý chênh lệch thanh toán và liên hệ hỗ trợ' },
];

export default function PricingPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 8 • Nghị định 248/2026/NĐ-CP"
      title="Chính sách về giá"
      description="Quy định công khai về giá bán hàng hóa số, dịch vụ, tình trạng thuế, các khoản chi phí phát sinh (0 ₫), nguyên tắc chốt giá và áp dụng mã giảm giá trên nền tảng PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Chính sách về giá này được công bố theo quy định tại{' '}
          <strong>Điều 8 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> quy định chi tiết một
          số điều của Luật Thương mại điện tử số 122/2025/QH15.
        </p>

        {/* 1. Đơn vị tiền tệ & niêm yết giá */}
        <section id="don-vi-tien-te" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Đơn vị tiền tệ và niêm yết giá công khai
          </h2>
          <p>
            Toàn bộ sản phẩm số, mã kích hoạt bản quyền và dịch vụ trên nền tảng PhoStore (và kênh
            Telegram Bot đồng bộ) được niêm yết công khai, thống nhất bằng{' '}
            <strong>Đồng Việt Nam (VND)</strong>.
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              Đơn giá bán của từng sản phẩm/dịch vụ được hiển thị trực tiếp, rõ ràng tại trang danh
              mục sản phẩm, trang chi tiết sản phẩm, giỏ hàng và màn hình xác nhận thanh toán.
            </li>
            <li>
              Toàn bộ cấu phần giá (tạm tính, mức giảm giá nếu có, phí phát sinh và tổng số tiền
              thanh toán cuối cùng) được hiển thị đầy đủ trước khi người mua nhấn xác nhận đặt hàng.
            </li>
          </ul>
        </section>

        {/* 2. Cấu phần giá, thuế và chi phí liên quan */}
        <section id="cau-phan-gia-thue-phi" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Cấu phần giá, thuế và các khoản chi phí liên quan
          </h2>
          <div className="rounded-none border-l-2 border-emerald-500 bg-emerald-50/60 p-4 space-y-1.5">
            <span className="font-bold text-emerald-950 block">Minh bạch tổng chi phí thanh toán:</span>
            <p className="text-xs text-emerald-900 leading-relaxed">
              Giá niêm yết là giá bán cuối cùng người mua phải thanh toán trên nền tảng PhoStore.{' '}
              <strong>Phí xử lý thanh toán: 0 ₫</strong> và{' '}
              <strong>Phí giao hàng/bàn giao trực tuyến: 0 ₫</strong>. Không phát sinh phụ phí ẩn
              trong quá trình giao dịch.
            </p>
          </div>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Tình trạng thuế:</strong> Giá niêm yết trên website đã bao gồm nghĩa vụ thuế
              theo phương pháp kê khai, nộp thuế hiện hành áp dụng đối với Hộ kinh doanh chủ quản
              nền tảng theo quy định pháp luật thuế Việt Nam. Trường hợp có thay đổi chính sách thuế
              ảnh hưởng đến cấu phần giá, PhoStore sẽ cập nhật công khai trên nền tảng trước khi áp
              dụng.
            </li>
            <li>
              <strong>Chi phí bàn giao / vận chuyển:</strong> Sản phẩm và dịch vụ được cung ứng hoàn
              toàn trực tuyến với mức phí <strong>0 ₫</strong> (không phát sinh cước vận chuyển vật
              lý).
            </li>
            <li>
              <strong>Phí dịch vụ ngân hàng (nếu có):</strong> PhoStore không thu bất kỳ khoản phụ
              phí thanh toán nào. Phí chuyển tiền liên ngân hàng (nếu ngân hàng của người mua có áp
              dụng) thực hiện theo biểu phí công khai của ngân hàng nơi người mua mở tài khoản.
            </li>
          </ul>
        </section>

        {/* 3. Nguyên tắc cập nhật giá và chốt giá */}
        <section id="thay-doi-va-chot-gia" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Nguyên tắc cập nhật giá và thời điểm chốt giá
          </h2>
          <p>
            Giá bán niêm yết có thể được điều chỉnh công khai theo biến động chi phí nguồn cung bản
            quyền và tỷ giá quốc tế, tuân theo các nguyên tắc sau:
          </p>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Đối chiếu giá tại bước thanh toán:</strong> Tại màn hình{' '}
              <Link href="/checkout" className="text-brand-700 font-semibold hover:underline">
                Thanh toán
              </Link>
              , hệ thống kiểm tra đơn giá mới nhất từ máy chủ. Nếu giá thay đổi so với thời điểm
              thêm vào giỏ hàng, hệ thống thông báo rõ đơn giá cũ và đơn giá mới để người mua chủ
              động xác nhận lại trước khi đặt hàng.
            </li>
            <li>
              <strong>Thời điểm chốt giá cố định:</strong> Ngay khi người mua nhấn{' '}
              <em>&ldquo;Tạo mã thanh toán VietQR&rdquo;</em> hoặc xác nhận thanh toán bằng{' '}
              <em>&ldquo;Số dư ví&rdquo;</em>, tổng số tiền đơn hàng được cố định và không thay đổi
              trong suốt thời hạn hiệu lực của phiên giao dịch (15 phút đối với mã VietQR).
            </li>
            <li>
              <strong>Bảo vệ trước biến động bất thường:</strong> Nếu phiên thanh toán hết hạn mà
              chưa thanh toán hoặc giá nguồn biến động vượt ngưỡng an toàn trước khi chốt đơn, hệ
              thống sẽ tạm dừng khởi tạo đơn để đảm bảo minh bạch cho hai bên.
            </li>
          </ol>
        </section>

        {/* 4. Mã giảm giá và khuyến mại */}
        <section id="ma-giam-gia" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Quy tắc áp dụng mã giảm giá và khuyến mại
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              Người mua có thể nhập mã giảm giá hợp lệ tại bước thanh toán; số tiền giảm và tổng
              tiền thực trả được hiển thị chi tiết trước khi xác nhận đơn hàng.
            </li>
            <li>
              Điều kiện áp dụng của từng mã giảm giá (thời gian hiệu lực, nhóm sản phẩm áp dụng, giá
              trị đơn tối thiểu, giới hạn lượt dùng) được công bố kèm theo chương trình. Mỗi đơn
              hàng áp dụng tối đa 01 mã giảm giá và không quy đổi thành tiền mặt.
            </li>
          </ul>
        </section>

        {/* 5. Đối soát chênh lệch */}
        <section id="doi-soat-chenh-lech" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Xử lý chênh lệch thanh toán và liên hệ hỗ trợ
          </h2>
          <p>
            Trường hợp người mua chuyển khoản sai số tiền so với tổng tiền đã chốt trên đơn hàng
            hoặc có thắc mắc về giá niêm yết, vui lòng liên hệ ngay bộ phận hỗ trợ kèm mã đơn hàng
            và biên lai chuyển khoản để được đối soát, xử lý theo{' '}
            <Link href="/policies/refund" className="text-brand-700 font-semibold hover:underline">
              Chính sách về đổi trả hàng và hoàn tiền
            </Link>
            .
          </p>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
