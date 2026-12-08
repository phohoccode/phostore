import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách về đổi trả hàng và hoàn tiền | PhoStore',
  description:
    'Quy định chi tiết về điều kiện hàng hóa được đổi trả/hoàn tiền, thời hạn yêu cầu, quy trình tiếp nhận xử lý, phương thức thực hiện và chi phí hoàn trả theo Điều 14 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'dieu-kien-doi-tra-hoan-tien', title: '1. Điều kiện về hàng hóa được đổi trả và hoàn tiền' },
  { id: 'thoi-han-yeu-cau', title: '2. Thời hạn yêu cầu đổi trả hàng và hoàn tiền' },
  { id: 'quy-trinh-tiep-nhan-xu-ly', title: '3. Quy trình tiếp nhận và xử lý yêu cầu đổi trả, hoàn tiền' },
  { id: 'phuong-thuc-doi-tra-hoan-tien', title: '4. Phương thức đổi trả hàng và hoàn tiền' },
  { id: 'chi-phi-hoan-tra', title: '5. Chi phí hoàn trả của các bên' },
];

export default function RefundPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 14 • Nghị định 248/2026/NĐ-CP"
      title="Chính sách về đổi trả hàng và hoàn tiền"
      description="Quy định công khai về điều kiện, thời hạn yêu cầu, quy trình tiếp nhận xử lý, phương thức đổi trả/hoàn tiền và chi phí hoàn trả đối với hàng hóa số tại PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Chính sách về đổi trả hàng và hoàn tiền này được xây dựng và công bố theo{' '}
          <strong>Điều 14 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> áp dụng cho các sản
          phẩm số kinh doanh trên nền tảng PhoStore. Đối với việc chấm dứt dịch vụ đang sử dụng, vui
          lòng xem riêng tại{' '}
          <Link
            href="/policies/service-termination"
            className="text-brand-700 font-semibold hover:underline"
          >
            Chính sách chấm dứt dịch vụ và hoàn tiền (Điều 16)
          </Link>
          .
        </p>

        {/* 1. Điều kiện về hàng hóa được đổi trả và hoàn tiền */}
        <section id="dieu-kien-doi-tra-hoan-tien" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Điều kiện về hàng hóa được đổi trả và hoàn tiền
          </h2>
          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900">
              1.1. Các trường hợp được chấp nhận đổi mới hoặc hoàn tiền 100%:
            </h3>
            <ul className="list-disc pl-5 space-y-2 text-slate-600">
              <li>
                <strong>Không bàn giao được hàng sau khi thanh toán:</strong> Người mua đã thanh
                toán thành công nhưng kho nguồn hết hàng hoặc lỗi kỹ thuật khiến PhoStore không thể
                bàn giao sản phẩm trong vòng <strong>24 giờ</strong>.
              </li>
              <li>
                <strong>Hàng hóa số sai khác so với mô tả:</strong> Tệp tin, mã bản quyền hoặc thông
                tin bàn giao không đúng phiên bản, định dạng, tính năng hoặc thông số kỹ thuật công
                bố trên trang chi tiết sản phẩm.
              </li>
              <li>
                <strong>Lỗi kỹ thuật từ thời điểm bàn giao:</strong> Tệp tin <code>.ZIP</code> bị
                hỏng không thể giải nén, mã kích hoạt không hợp lệ hoặc đã qua sử dụng trước thời
                điểm giao hàng và PhoStore không thể khắc phục hoặc cấp mã thay thế hợp lệ trong
                vòng 24 giờ kể từ khi tiếp nhận phản ánh.
              </li>
              <li>
                <strong>Hủy đơn trước khi thanh toán:</strong> Đơn hàng đang ở trạng thái{' '}
                <em>&ldquo;Chờ thanh toán&rdquo;</em> có thể hủy trực tiếp bất kỳ lúc nào mà không
                phát sinh nghĩa vụ thanh toán.
              </li>
            </ul>
          </div>

          <div className="space-y-2 pt-1">
            <h3 className="font-semibold text-slate-900">
              1.2. Các trường hợp không áp dụng đổi trả, hoàn tiền:
            </h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                Sản phẩm số đã được bàn giao đúng mô tả, hoạt động bình thường nhưng người mua thay
                đổi nhu cầu cá nhân hoặc đặt nhầm phiên bản sau khi đã tiếp nhận mã bản quyền/tải
                tệp tin thành công (do đặc thù hàng hóa số không thể hoàn nguyên trạng thái chưa sử
                dụng).
              </li>
              <li>
                Lỗi phát sinh do người mua vi phạm điều khoản sử dụng của nhà phát triển gốc (chia
                sẻ tài khoản trái phép, tự ý đổi thông tin bảo mật sai hướng dẫn, lạm dụng hệ thống).
              </li>
              <li>Yêu cầu gửi sau khi đã hết thời hạn yêu cầu đổi trả/bảo hành của gói sản phẩm.</li>
            </ul>
          </div>
        </section>

        {/* 2. Thời hạn yêu cầu */}
        <section id="thoi-han-yeu-cau" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Thời hạn yêu cầu đổi trả hàng và hoàn tiền
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Đối với lỗi sai mô tả, tệp hỏng hoặc mã kích hoạt lỗi khi nhận hàng:</strong>{' '}
              Người mua gửi yêu cầu trong vòng <strong>07 ngày</strong> kể từ thời điểm đơn hàng
              được bàn giao thành công (hoặc theo thời hạn bảo hành ghi cụ thể trên từng sản phẩm
              nếu dài hơn 07 ngày, ví dụ 30 ngày theo chu kỳ gói).
            </li>
            <li>
              <strong>Đối với đơn hàng đã thanh toán nhưng không bàn giao được:</strong> Người mua
              có quyền yêu cầu hủy đơn và hoàn tiền ngay khi quá <strong>24 giờ</strong> kể từ thời
              điểm xác nhận thanh toán.
            </li>
          </ul>
        </section>

        {/* 3. Quy trình tiếp nhận và xử lý */}
        <section id="quy-trinh-tiep-nhan-xu-ly" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Quy trình tiếp nhận và xử lý yêu cầu đổi trả, hoàn tiền
          </h2>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Bước 1 – Gửi yêu cầu:</strong> Người mua gửi yêu cầu trực tiếp trên đơn hàng
              tại mục{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng &amp; Bản quyền
              </Link>{' '}
              hoặc qua Email, Số điện thoại, Telegram{' '}
              <a
                href="https://t.me/phohoccode"
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 font-semibold hover:underline"
              >
                @phohoccode
              </a>{' '}
              kèm Mã đơn hàng (<code>#SS...</code>) và hình ảnh/mô tả lỗi.
            </li>
            <li>
              <strong>Bước 2 – Xác nhận tiếp nhận &amp; đối soát kỹ thuật:</strong> PhoStore xác
              nhận tiếp nhận và kiểm tra nhật ký đơn hàng, trạng thái thanh toán payOS, nhật ký cấp
              phát trong vòng tối đa <strong>24 giờ làm việc</strong>.
            </li>
            <li>
              <strong>Bước 3 – Thông báo kết quả &amp; thống nhất phương án:</strong> Thông báo rõ
              tính hợp lệ của yêu cầu; trường hợp đủ điều kiện, tiến hành đổi mới sản phẩm tương
              đương hoặc lập lệnh hoàn tiền theo lựa chọn của người mua.
            </li>
            <li>
              <strong>Bước 4 – Hoàn tất xử lý &amp; cung cấp chứng từ:</strong> Bàn giao sản phẩm
              đổi mới trong vòng 24 giờ hoặc hoàn tiền trong vòng <strong>24 đến 48 giờ làm việc</strong>{' '}
              và gửi ảnh chụp biên lai chuyển khoản / xác nhận cập nhật số dư cho người mua.
            </li>
          </ol>
        </section>

        {/* 4. Phương thức đổi trả và hoàn tiền */}
        <section id="phuong-thuc-doi-tra-hoan-tien" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Phương thức đổi trả hàng và hoàn tiền
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Phương thức đổi hàng:</strong> Cấp mới trực tuyến tệp tin (<code>.ZIP</code>)
              hoặc mã bản quyền/tài khoản thay thế hợp lệ ngay trên trang chi tiết đơn hàng của
              người mua (không yêu cầu gửi hoàn hàng vật lý).
            </li>
            <li>
              <strong>Phương thức hoàn tiền cho đơn thanh toán qua VietQR:</strong> Hoàn trả 100%
              giá trị hợp lệ qua <strong>chuyển khoản ngân hàng trực tiếp</strong> về tài khoản ngân
              hàng chính chủ do người mua chỉ định.
            </li>
            <li>
              <strong>Phương thức hoàn tiền cho đơn thanh toán bằng Số dư ví nội bộ:</strong> Hoàn
              trả 100% vào <strong>Số dư ví trên tài khoản PhoStore</strong> hoặc chuyển khoản ngân
              hàng chính chủ theo yêu cầu của người mua.
            </li>
          </ul>
        </section>

        {/* 5. Chi phí hoàn trả của các bên */}
        <section id="chi-phi-hoan-tra" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Chi phí hoàn trả của các bên
          </h2>
          <div className="rounded-none border-l-2 border-emerald-500 bg-emerald-50/60 p-4 space-y-1.5">
            <span className="font-bold text-emerald-950 block">Người mua không phải chịu bất kỳ chi phí hoàn trả nào (0 ₫):</span>
            <p className="text-xs text-emerald-900 leading-relaxed">
              Do sản phẩm là hàng hóa số được xử lý trực tuyến, mọi chi phí kỹ thuật cấp đổi hoặc
              phí chuyển khoản ngân hàng khi thực hiện hoàn tiền đều do <strong>PhoStore chịu 100%</strong>.
              Người mua nhận đủ 100% giá trị hợp lệ của đơn hàng mà không bị khấu trừ phí xử lý.
            </p>
          </div>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
