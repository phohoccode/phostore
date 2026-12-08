import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách thanh toán | PhoStore',
  description:
    'Quy định công khai các phương thức thanh toán áp dụng (VietQR qua payOS và Số dư ví trả trước nội bộ) và phương thức hoàn tiền theo Điều 10 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'phuong-thuc-thanh-toan', title: '1. Các phương thức thanh toán được chấp nhận' },
  { id: 'quy-trinh-thanh-toan-vietqr', title: '2. Hướng dẫn quy trình thanh toán qua VietQR (payOS)' },
  { id: 'so-du-vi-noi-bo', title: '3. Hướng dẫn thanh toán bằng Số dư ví trả trước nội bộ' },
  { id: 'phuong-thuc-hoan-tien', title: '4. Phương thức hoàn tiền khi đổi trả hàng hoặc chấm dứt dịch vụ' },
  { id: 'xu-ly-su-co-bao-mat', title: '5. Xử lý sự cố giao dịch và an toàn thanh toán' },
];

export default function PaymentPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 10 • Nghị định 248/2026/NĐ-CP"
      title="Chính sách thanh toán"
      description="Quy định chi tiết các phương thức thanh toán được áp dụng trên nền tảng PhoStore, quy trình thanh toán an toàn và phương thức hoàn tiền cho người mua."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Chính sách thanh toán này được xây dựng và công bố công khai theo{' '}
          <strong>Điều 10 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> quy định chi tiết một
          số điều của Luật Thương mại điện tử số 122/2025/QH15.
        </p>

        {/* 1. Phương thức thanh toán */}
        <section id="phuong-thuc-thanh-toan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Các phương thức thanh toán được chấp nhận
          </h2>
          <p>
            Nền tảng PhoStore áp dụng <strong>02 phương thức thanh toán trực tuyến</strong> bằng
            Đồng Việt Nam (VND), hoạt động tự động 24/7 và hoàn toàn miễn phí xử lý giao dịch (0 ₫):
          </p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Phương thức 1 – Chuyển khoản ngân hàng qua mã VietQR (cổng payOS):</strong>{' '}
              Người mua quét mã VietQR chuẩn Napas bằng ứng dụng Mobile Banking của các ngân hàng
              tại Việt Nam (Vietcombank, MBBank, Techcombank, BIDV, VPBank, ACB, v.v.) hoặc các ví
              điện tử hỗ trợ quét VietQR. Hệ thống tự động đối soát và xác nhận thanh toán ngay lập
              tức.
            </li>
            <li>
              <strong>Phương thức 2 – Thanh toán bằng Số dư ví trả trước nội bộ trên tài khoản PhoStore:</strong>{' '}
              Người mua đã đăng nhập có thể nạp trước tiền qua mã VietQR vào số dư tài khoản tại mục{' '}
              <Link href="/account/wallet" className="text-brand-700 font-semibold hover:underline">
                Ví của tôi
              </Link>{' '}
              để thanh toán nhanh các đơn hàng trên website PhoStore mà không cần quét QR lại mỗi
              lần đặt mua.
            </li>
          </ul>
          <p className="text-xs text-slate-500">
            <em>
              Lưu ý: Nền tảng không áp dụng hình thức thanh toán tiền mặt khi nhận hàng (COD) do đặc
              thù sản phẩm/dịch vụ được bàn giao hoàn toàn trực tuyến.
            </em>
          </p>
        </section>

        {/* 2. Quy trình VietQR */}
        <section id="quy-trinh-thanh-toan-vietqr" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Hướng dẫn quy trình thanh toán qua VietQR (payOS)
          </h2>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Bước 1 – Kiểm tra đơn hàng:</strong> Chọn sản phẩm/dịch vụ, kiểm tra số lượng,
              đơn giá, mã giảm giá (nếu có) và tổng tiền thanh toán tại trang Thanh toán.
            </li>
            <li>
              <strong>Bước 2 – Tạo mã VietQR:</strong> Chọn phương thức <em>Chuyển khoản VietQR</em>{' '}
              và nhấn <em>&ldquo;Tạo mã thanh toán VietQR&rdquo;</em>. Mã QR có thời hạn hiệu lực{' '}
              <strong>15 phút</strong>, chứa sẵn số tiền chính xác, thông tin tài khoản thụ hưởng và
              nội dung chuyển khoản gắn với mã đơn hàng.
            </li>
            <li>
              <strong>Bước 3 – Thực hiện chuyển khoản:</strong> Mở ứng dụng ngân hàng, quét mã
              VietQR và xác nhận thanh toán. Trường hợp nhập tay số tài khoản, người mua cần giữ
              nguyên chính xác 100% số tiền và nội dung chuyển khoản hiển thị trên màn hình.
            </li>
            <li>
              <strong>Bước 4 – Xác nhận tự động &amp; bàn giao:</strong> Ngay khi ngân hàng xử lý
              giao dịch thành công, cổng payOS gửi tín hiệu xác thực về PhoStore (thường trong 5 –
              15 giây), màn hình tự động chuyển trạng thái <em>&ldquo;Thanh toán thành công&rdquo;</em>{' '}
              và kích hoạt bàn giao sản phẩm/dịch vụ.
            </li>
          </ol>
        </section>

        {/* 3. Số dư ví nội bộ */}
        <section id="so-du-vi-noi-bo" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Hướng dẫn thanh toán bằng Số dư ví trả trước nội bộ
          </h2>
          <div className="rounded-none border-l-2 border-blue-500 bg-blue-50/60 p-4 space-y-1.5">
            <span className="font-bold text-blue-950 block">Bản chất Số dư ví trả trước nội bộ:</span>
            <p className="text-xs text-blue-900 leading-relaxed">
              &ldquo;Ví của tôi&rdquo; trên PhoStore là <strong>số dư ghi nhận trả trước nội bộ</strong>{' '}
              chỉ dùng để thanh toán đơn hàng trên website PhoStore. Hệ thống{' '}
              <strong>không phải ví điện tử / tổ chức trung gian thanh toán</strong>, không hỗ trợ
              chuyển tiền giữa các tài khoản người dùng và không sử dụng thanh toán ngoài phạm vi
              website PhoStore.
            </p>
          </div>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Nạp số dư:</strong> Người mua truy cập{' '}
              <Link href="/account/wallet" className="text-brand-700 font-semibold hover:underline">
                Ví của tôi
              </Link>{' '}
              (hoặc chọn nạp bổ sung tại màn hình Thanh toán), nhập số tiền cần nạp và chuyển khoản
              quét mã VietQR qua cổng payOS. Số dư được cộng tự động ngay khi giao dịch thành công
              (phí nạp: 0 ₫).
            </li>
            <li>
              <strong>Thanh toán đơn hàng:</strong> Tại trang Thanh toán, chọn phương thức{' '}
              <em>&ldquo;Số dư ví&rdquo;</em> và xác nhận. Hệ thống khấu trừ đúng tổng giá trị đơn
              hàng và bàn giao sản phẩm/dịch vụ tức thì.
            </li>
          </ul>
        </section>

        {/* 4. Phương thức hoàn tiền - bắt buộc theo Điều 10 */}
        <section id="phuong-thuc-hoan-tien" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Phương thức hoàn tiền khi đổi trả hàng hoặc chấm dứt dịch vụ
          </h2>
          <p>
            Trong các trường hợp phát sinh đổi trả hàng hóa số hoặc chấm dứt dịch vụ đủ điều kiện
            hoàn tiền, PhoStore thực hiện hoàn tiền minh bạch tương ứng theo phương thức người mua
            đã thanh toán:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Đối với đơn hàng thanh toán qua VietQR:</strong> Hoàn trả 100% số tiền hợp lệ
              bằng hình thức <strong>chuyển khoản ngân hàng trực tiếp</strong> về đúng tài khoản
              ngân hàng chính chủ do người mua cung cấp (phí chuyển khoản hoàn tiền do PhoStore chịu).
            </li>
            <li>
              <strong>Đối với đơn hàng thanh toán bằng Số dư ví trả trước nội bộ:</strong> Hoàn trả
              100% số tiền hợp lệ vào <strong>Số dư ví trên tài khoản PhoStore</strong> để sử dụng
              ngay cho đơn hàng khác, hoặc hoàn bằng <strong>chuyển khoản ngân hàng chính chủ</strong>{' '}
              theo yêu cầu của người mua.
            </li>
            <li>
              <strong>Thời hạn hoàn tiền:</strong> Từ <strong>24 đến 48 giờ làm việc</strong> kể từ
              thời điểm hoàn tất xác minh kỹ thuật và nhận đủ thông tin tài khoản ngân hàng nhận
              tiền (nếu hoàn qua ngân hàng). Sau khi hoàn tất, PhoStore cung cấp biên lai chuyển
              khoản hoặc cập nhật nhật ký số dư công khai trong tài khoản người mua.
            </li>
          </ul>
          <p>
            Điều kiện và quy trình chi tiết được quy định thống nhất tại{' '}
            <Link href="/policies/refund" className="text-brand-700 font-semibold hover:underline">
              Chính sách về đổi trả hàng và hoàn tiền (Điều 14)
            </Link>{' '}
            và{' '}
            <Link
              href="/policies/service-termination"
              className="text-brand-700 font-semibold hover:underline"
            >
              Chính sách chấm dứt dịch vụ và hoàn tiền (Điều 16)
            </Link>
            .
          </p>
        </section>

        {/* 5. Xử lý sự cố & an toàn thanh toán */}
        <section id="xu-ly-su-co-bao-mat" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Xử lý sự cố giao dịch và an toàn thanh toán
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Bảo mật giao dịch:</strong> Toàn bộ giao dịch chuyển khoản VietQR được kết nối
              qua đơn vị trung gian thanh toán payOS tuân thủ tiêu chuẩn bảo mật và quy định của
              Ngân hàng Nhà nước Việt Nam. PhoStore không lưu trữ thông tin thẻ, mật khẩu hay mã OTP
              ngân hàng của người mua.
            </li>
            <li>
              <strong>Xử lý chậm xác nhận hoặc chuyển sai nội dung/số tiền:</strong> Nếu tài khoản
              ngân hàng đã bị trừ tiền nhưng đơn hàng chưa cập nhật trạng thái sau 03 phút, người
              mua kiểm tra tại{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng &amp; Bản quyền
              </Link>{' '}
              và gửi ảnh chụp biên lai kèm mã đơn hàng đến bộ phận hỗ trợ dưới đây để đối soát thủ
              công ngay với payOS và hoàn tất cấp phát hoặc hoàn tiền.
            </li>
          </ul>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
