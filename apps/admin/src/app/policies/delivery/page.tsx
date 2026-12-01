import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';

export const metadata: Metadata = {
  title: 'Chính sách giao nhận sản phẩm số | PhoStore',
  description:
    'Quy định về phương thức bàn giao trực tuyến, tải tệp tin bản quyền (.ZIP) và thời gian hoàn thành giao hàng số tại PhoStore.',
};

const TOC = [
  { id: 'dac-thu-san-pham', title: '1. Đặc thù sản phẩm số & Phạm vi giao nhận' },
  { id: 'phuong-thuc-giao-nhan', title: '2. Các phương thức bàn giao chính thức' },
  { id: 'thoi-gian-ban-giao', title: '3. Thời gian xử lý & Bàn giao sản phẩm' },
  { id: 'kiem-tra-tiep-nhan', title: '4. Hướng dẫn kiểm tra & Tiếp nhận tài nguyên' },
  { id: 'su-co-giao-hang', title: '5. Xử lý sự cố chậm trễ hoặc giao hàng gián đoạn' },
  { id: 'cham-dut-cung-cap', title: '6. Tạm ngưng, chấm dứt dịch vụ & Lưu trữ tệp' },
];

export default function DeliveryPolicyPage() {
  return (
    <PolicyLayout
      badge="Phương thức cung ứng dịch vụ"
      title="Chính sách giao nhận sản phẩm số"
      description="Quy chế bàn giao trực tuyến tài nguyên số, bản quyền phần mềm và tệp tin điện tử tại website PhoStore."
      lastUpdated="01/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="dac-thu-san-pham" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Đặc thù sản phẩm số & Phạm vi giao nhận
          </h2>
          <div className="rounded-none border-l-2 border-blue-500 bg-blue-50/60 p-4 space-y-1.5">
            <span className="font-bold text-blue-950 block">Phân phối hoàn toàn trên không gian số:</span>
            <p className="text-xs text-blue-900">
              Các sản phẩm và dịch vụ được cung cấp trên website PhoStore là <strong>hàng hóa và dịch vụ số</strong> (digital goods).
              PhoStore <strong>không áp dụng hình thức vận chuyển cơ học/vật lý</strong> qua bưu điện hoặc các hãng chuyển phát thông thường.
            </p>
          </div>
          <p>
            Phạm vi sản phẩm bao gồm: tệp tin dữ liệu, mã bản quyền kích hoạt phần mềm, tài khoản dịch vụ bản quyền và các gói tài nguyên lập trình.
          </p>
        </section>

        {/* Section 2 */}
        <section id="phuong-thuc-giao-nhan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Các phương thức bàn giao chính thức
          </h2>
          <p>
            Khách hàng sau khi hoàn tất thanh toán có thể tiếp nhận sản phẩm số thông qua các kênh chính thức sau:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Cấp phát trực tiếp trên trang chi tiết đơn hàng:</strong> Sau khi cổng payOS xác nhận thanh toán, hệ thống hiển thị trực tiếp dữ liệu bản quyền, thông tin đăng nhập hoặc hướng dẫn kích hoạt ngay trên giao diện web.
            </li>
            <li>
              <strong>Tải về gói tệp tin bảo mật (.ZIP):</strong> Đối với các gói tài nguyên dạng file, hệ thống chỉ cho phép tải tệp trực tiếp từ phiên đăng nhập hợp lệ của chính bạn để đảm bảo an toàn.
            </li>
            <li>
              <strong>Tra cứu và tải lại tại Khu vực khách hàng:</strong> Khách hàng có thể truy cập bất kỳ lúc nào vào mục{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng & Bản quyền
              </Link>{' '}
              để xem lại toàn bộ lịch sử và tải lại tài nguyên số đã mua.
            </li>
            <li>
              <strong>Đồng bộ qua Telegram Bot:</strong> Nếu khách hàng đã liên kết tài khoản, thông báo xác nhận kèm tóm tắt đơn hàng sẽ được gửi trực tiếp về Telegram cá nhân.
            </li>
          </ul>
        </section>

        {/* Section 3 */}
        <section id="thoi-gian-ban-giao" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Thời gian xử lý & Bàn giao sản phẩm
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Giao hàng tự động tức thì (Kho có sẵn):</strong> Đối với các sản phẩm có trạng thái còn hàng trong kho tự động, thời gian hoàn thành bàn giao diễn ra từ <strong>5 giây đến 3 phút</strong> ngay sau khi hệ thống ghi nhận thanh toán thành công.
            </li>
            <li>
              <strong>Giao hàng cần xử lý kỹ thuật / Đặt trước:</strong> Đối với một số dịch vụ đòi hỏi thao tác kích hoạt chuyên biệt từ đối tác quốc tế hoặc sản phẩm tạm hết kho tự động, thời gian bàn giao dự kiến từ <strong>15 phút đến tối đa 24 giờ</strong>. Nhân viên hỗ trợ sẽ thông báo cụ thể thời gian tới khách hàng qua kênh Telegram hoặc email.
            </li>
          </ul>
        </section>

        {/* Section 4 */}
        <section id="kiem-tra-tiep-nhan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Hướng dẫn kiểm tra & Tiếp nhận tài nguyên
          </h2>
          <p>
            Khi nhận được thông tin bàn giao sản phẩm số, Quý khách vui lòng thực hiện các bước sau:
          </p>
          <ol className="list-decimal pl-5 space-y-1.5 text-slate-600">
            <li>Kiểm tra tính nguyên vẹn của thông tin hoặc tệp tin .ZIP tải về.</li>
            <li>Thực hiện kích hoạt hoặc kiểm tra quyền truy cập theo hướng dẫn đính kèm trên đơn hàng.</li>
            <li>Tải về và sao lưu dữ liệu dự phòng vào thiết bị an toàn của cá nhân.</li>
          </ol>
        </section>

        {/* Section 5 */}
        <section id="su-co-giao-hang" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Xử lý sự cố chậm trễ hoặc giao hàng gián đoạn
          </h2>
          <p>
            Trường hợp khách hàng đã thanh toán thành công nhưng đơn hàng gặp sự cố gián đoạn (ví dụ: hệ thống đối tác tạm gián đoạn, lỗi đường truyền hoặc nghẽn mạng):
          </p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              Hệ thống tự động chuyển đơn sang hàng đợi chờ đối soát và bảo toàn trọn vẹn số tiền thanh toán của Quý khách.
            </li>
            <li>
              Quý khách vui lòng liên hệ ngay với kỹ thuật viên qua Telegram{' '}
              <a
                href="https://t.me/phohoccode"
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 font-semibold hover:underline"
              >
                @phohoccode
              </a>{' '}
              để được cấp phát thủ công hoặc kích hoạt quyền lợi hoàn tiền nếu kho không thể cung ứng.
            </li>
          </ul>
        </section>

        {/* Section 6 */}
        <section id="cham-dut-cung-cap" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            6. Tạm ngưng, chấm dứt dịch vụ &amp; Lưu trữ tệp bàn giao
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Lưu trữ dữ liệu bàn giao:</strong> Lịch sử đơn hàng và dữ liệu bàn giao sản
              phẩm số (bao gồm liên kết tải gói tệp <code>.ZIP</code>) được lưu trữ bảo mật trong
              tài khoản khách hàng tối thiểu <strong>03 năm</strong> kể từ ngày giao dịch phát sinh
              (trừ trường hợp khách hàng chủ động yêu cầu xóa dữ liệu tài khoản theo Chính sách bảo
              mật).
            </li>
            <li>
              <strong>Chấm dứt cung cấp dịch vụ:</strong> Quyền sử dụng dịch vụ/bản quyền kết thúc
              khi hết thời hạn sử dụng ghi trên gói sản phẩm hoặc khi đơn hàng bị chấm dứt do vi phạm
              điều khoản sử dụng (chi tiết xem tại{' '}
              <Link href="/policies/refund" className="text-brand-700 font-semibold hover:underline">
                Chính sách đổi trả &amp; hoàn tiền
              </Link>
              ).
            </li>
          </ul>
        </section>
      </div>
    </PolicyLayout>
  );
}
