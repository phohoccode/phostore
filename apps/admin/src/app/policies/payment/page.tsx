import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách thanh toán trực tuyến | PhoStore',
  description:
    'Hướng dẫn hình thức thanh toán chuyển khoản ngân hàng quét mã VietQR tự động 24/7 qua cổng trung gian thanh toán payOS tại PhoStore.',
};

const TOC = [
  { id: 'hinh-thuc-thanh-toan', title: '1. Phương thức thanh toán chấp nhận' },
  { id: 'quy-trinh-thanh-toan', title: '2. Quy trình thanh toán VietQR từng bước' },
  { id: 'so-du-vi-noi-bo', title: '3. Số dư ví & Nạp ví trả trước nội bộ' },
  { id: 'chi-phi-giao-dich', title: '4. Biểu phí & Tính toàn vẹn giá bán' },
  { id: 'noi-dung-chuyen-khoan', title: '5. Yêu cầu về mã đơn & Nội dung chuyển khoản' },
  { id: 'xu-ly-su-co', title: '6. Xử lý trường hợp chậm trễ hoặc phát sinh lỗi' },
  { id: 'bao-mat-thanh-toan', title: '7. An toàn giao dịch tài chính' },
];

export default function PaymentPolicyPage() {
  return (
    <PolicyLayout
      badge="Giao dịch trực tuyến an toàn"
      title="Chính sách thanh toán"
      description="Quy định và hướng dẫn thanh toán tự động qua chuyển khoản VietQR (payOS) và Số dư ví trả trước nội bộ tại website PhoStore."
      lastUpdated="01/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="hinh-thuc-thanh-toan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Phương thức thanh toán chấp nhận
          </h2>
          <p>
            Nhằm đảm bảo an toàn tuyệt đối, tối ưu hóa tốc độ xử lý và minh bạch đối soát, website
            PhoStore cung cấp <strong>02 phương thức thanh toán trực tuyến</strong>:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Chuyển khoản ngân hàng quét mã VietQR tự động 24/7 qua cổng payOS:</strong> Hỗ
              trợ tất cả ứng dụng Mobile Banking tại Việt Nam (Vietcombank, MBBank, Techcombank,
              BIDV, VPBank, ACB, v.v.) và các ví điện tử hỗ trợ quét chuẩn Napas VietQR (MoMo,
              Viettel Money, VNPay, ZaloPay, v.v.).
            </li>
            <li>
              <strong>Thanh toán bằng Số dư ví trả trước nội bộ trên tài khoản PhoStore:</strong>{' '}
              Khách hàng đã đăng nhập có thể nạp trước tiền qua VietQR vào số dư tài khoản tại mục{' '}
              <Link href="/account/wallet" className="text-brand-700 font-semibold hover:underline">
                Ví của tôi
              </Link>{' '}
              để thanh toán tức thì đơn hàng trên website mà không cần quét QR lại mỗi lần mua.
            </li>
            <li>
              Giao dịch qua hai phương thức đều xử lý tự động 24/7, kể cả ngày nghỉ, ngày lễ và
              ngoài giờ hành chính.
            </li>
          </ul>
        </section>

        {/* Section 2 */}
        <section id="quy-trinh-thanh-toan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Quy trình thanh toán VietQR từng bước
          </h2>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Bước 1 - Lựa chọn sản phẩm:</strong> Khách hàng chọn gói bản quyền hoặc tài
              nguyên số cần mua trên website và bấm vào giỏ hàng hoặc nút &ldquo;Mua ngay&rdquo;.
            </li>
            <li>
              <strong>Bước 2 - Tạo mã thanh toán:</strong> Tại trang Xác nhận đơn hàng,
              khách hàng kiểm tra tóm tắt chi phí và nhấn &ldquo;Tạo mã thanh toán VietQR&rdquo;.
            </li>
            <li>
              <strong>Bước 3 - Quét mã VietQR:</strong> Màn hình thanh toán hiển thị mã QR có chứa đầy
              đủ số tiền, tên tài khoản thụ hưởng và cú pháp nội dung chuyển khoản theo chuẩn VietQR.
              Khách hàng mở ứng dụng ngân hàng, chọn tính năng quét QR và xác nhận giao dịch.
            </li>
            <li>
              <strong>Bước 4 - Xác nhận tự động & Bàn giao:</strong> Cổng payOS gửi tín hiệu xác thực
              ngay khi tiền vào tài khoản. Màn hình tự động chuyển sang trạng thái &ldquo;Thanh toán
              thành công&rdquo; và cấp phát thông tin sản phẩm số hoặc gói tệp tin tải về.
            </li>
          </ol>
        </section>

        {/* Section 3: Wallet */}
        <section id="so-du-vi-noi-bo" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Số dư ví & Nạp ví trả trước nội bộ
          </h2>
          <div className="rounded-none border-l-2 border-blue-500 bg-blue-50/60 p-4 space-y-1.5">
            <span className="font-bold text-blue-950 block">Bản chất số dư tài khoản nội bộ:</span>
            <p className="text-xs text-blue-900 leading-relaxed">
              &ldquo;Ví của tôi&rdquo; trên PhoStore là <strong>số dư ghi nhận trả trước nội bộ</strong>{' '}
              chỉ dùng để mua sản phẩm số tại website PhoStore. Hệ thống{' '}
              <strong>không phải ví điện tử / tổ chức trung gian thanh toán</strong>, không hỗ trợ
              chuyển tiền giữa các người dùng và không hỗ trợ thanh toán ngoài phạm vi website.
            </p>
          </div>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Cách nạp tiền vào ví:</strong> Khách hàng đăng nhập, truy cập{' '}
              <Link href="/account/wallet" className="text-brand-700 font-semibold hover:underline">
                Ví của tôi
              </Link>{' '}
              (hoặc chọn nạp nhanh ngay tại màn hình Thanh toán khi số dư không đủ), nhập số tiền
              cần nạp và quét mã VietQR qua cổng payOS. Số dư khả dụng được cộng tự động ngay khi
              payOS xác nhận giao dịch (phí nạp: 0 ₫).
            </li>
            <li>
              <strong>Thanh toán đơn hàng bằng Số dư ví:</strong> Tại trang Thanh toán, khách hàng
              chọn phương thức <em>&ldquo;Số dư ví&rdquo;</em>. Hệ thống kiểm tra số dư khả dụng và
              khấu trừ chính xác giá trị đơn hàng để kích hoạt bàn giao tức thì.
            </li>
            <li>
              <strong>Xử lý số dư khi hủy đơn hoặc hoàn tiền:</strong> Nếu đơn hàng thanh toán bằng
              Số dư ví bị lỗi cung ứng không thể khắc phục, tiền được hoàn trả 100% lại vào Số dư
              ví hoặc hoàn về tài khoản ngân hàng chính chủ theo thỏa thuận và quy định tại{' '}
              <Link href="/policies/refund" className="text-brand-700 font-semibold hover:underline">
                Chính sách đổi trả &amp; hoàn tiền
              </Link>
              .
            </li>
          </ul>
        </section>

        {/* Section 4 */}
        <section id="chi-phi-giao-dich" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Biểu phí & Tính toàn vẹn giá bán
          </h2>
          <div className="rounded-none border-l-2 border-emerald-500 bg-emerald-50/60 p-4 space-y-1.5">
            <span className="font-bold text-emerald-950 block">Miễn phí giao dịch hoàn toàn:</span>
            <p className="text-xs text-emerald-900">
              PhoStore không thu bất kỳ khoản phụ phí thanh toán nào. Số tiền hiển thị trên đơn hàng
              là số tiền cuối cùng khách hàng cần thanh toán (Phí xử lý giao dịch: 0 ₫).
            </p>
          </div>
          <p className="text-slate-600">
            Giá bán các gói sản phẩm số được niêm yết công khai bằng Đồng Việt Nam (VND). Giá tại
            thời điểm khách hàng tạo mã thanh toán được cố định và không thay đổi trong suốt thời gian
            hiệu lực của phiên giao dịch.
          </p>
        </section>

        {/* Section 5 */}
        <section id="noi-dung-chuyen-khoan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Yêu cầu về mã đơn & Nội dung chuyển khoản
          </h2>
          <p>
            Mã VietQR do hệ thống tạo ra đã được cấu hình sẵn nội dung chuyển khoản tự động tương ứng
            với mã đơn hàng của Quý khách.
          </p>
          <div className="rounded-none border-l-2 border-amber-500 bg-amber-50/70 p-4 space-y-1.5">
            <span className="font-bold text-amber-950 block">Lưu ý quan trọng:</span>
            <p className="text-xs text-amber-900 leading-relaxed">
              Nếu Quý khách chuyển khoản bằng hình thức nhập tay số tài khoản (không quét QR), Quý
              khách bắt buộc phải sao chép <strong>chính xác 100% nội dung chuyển khoản</strong> được
              hướng dẫn trên màn hình. Nếu nhập sai nội dung hoặc thiếu mã đơn, hệ thống sẽ không thể
              nhận diện tự động để cấp phát sản phẩm ngay lập tức.
            </p>
          </div>
        </section>

        {/* Section 6 */}
        <section id="xu-ly-su-co" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            6. Xử lý trường hợp chậm trễ hoặc phát sinh lỗi
          </h2>
          <p>
            Trong phần lớn trường hợp, hệ thống nhận diện giao dịch thành công trong vòng 5 - 15 giây.
            Nếu Quý khách đã bị trừ tiền thành công tại tài khoản ngân hàng nhưng hệ thống website chưa
            chuyển trạng thái sau 3 phút:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Kiểm tra tại Tra cứu đơn hàng:</strong> Quý khách truy cập trang{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng & Bản quyền
              </Link>{' '}
              để kiểm tra xem đơn hàng đã được ghi nhận hay chưa.
            </li>
            <li>
              <strong>Hỗ trợ đối soát thủ công:</strong> Quý khách gửi ảnh chụp biên lai chuyển tiền
              thành công kèm mã đơn hàng tới các kênh chính thức bên dưới (Telegram{' '}
              <a
                href="https://t.me/phohoccode"
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 font-semibold hover:underline"
              >
                @phohoccode
              </a>
              , Email hoặc Hotline). Kỹ thuật viên sẽ kiểm tra trực tiếp với cổng payOS và hoàn tất
              kích hoạt đơn hàng hoặc hoàn tiền nếu giao dịch không thể cung ứng.
            </li>
          </ul>
          <LegalEntityCard />
        </section>

        {/* Section 7 */}
        <section id="bao-mat-thanh-toan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            7. An toàn giao dịch tài chính
          </h2>
          <p>
            PhoStore không đóng vai trò tổ chức tài chính hoặc cổng thanh toán trực tiếp. Toàn bộ hạ
            tầng tiếp nhận thanh toán được vận hành thông qua payOS - đơn vị trung gian thanh toán tuân
            thủ tiêu chuẩn bảo mật PCI-DSS và các quy định của Ngân hàng Nhà nước Việt Nam.
          </p>
        </section>
      </div>
    </PolicyLayout>
  );
}
