import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách về phương thức cung cấp dịch vụ | PhoStore',
  description:
    'Quy định công khai về thời hạn sử dụng dịch vụ, loại thiết bị điện tử phù hợp, số lượng thiết bị đồng thời, cách sử dụng, tính năng chính và các hạn chế khi sử dụng dịch vụ theo Điều 15 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'pham-vi-dich-vu', title: '1. Phương thức cung cấp dịch vụ trực tuyến trên nền tảng' },
  { id: 'thoi-han-thiet-bi', title: '2. Thời hạn sử dụng dịch vụ, loại thiết bị phù hợp và số lượng thiết bị đồng thời' },
  { id: 'cach-su-dung-tinh-nang', title: '3. Mô tả cách sử dụng dịch vụ và các tính năng chính' },
  { id: 'han-che-su-dung', title: '4. Thông báo về các hạn chế trong quá trình sử dụng dịch vụ' },
  { id: 'ho-tro-bao-hanh', title: '5. Hỗ trợ kỹ thuật và bảo hành trong thời gian sử dụng dịch vụ' },
];

export default function ServiceDeliveryPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 15 • Nghị định 248/2026/NĐ-CP"
      title="Chính sách về phương thức cung cấp dịch vụ"
      description="Công khai đầy đủ thông tin về thời hạn sử dụng, loại thiết bị tương thích, số lượng thiết bị được phép sử dụng đồng thời, cách sử dụng, tính năng chính và các hạn chế của dịch vụ số tại PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Chính sách về phương thức cung cấp dịch vụ này được xây dựng và công bố theo{' '}
          <strong>Điều 15 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> áp dụng đối với các
          dịch vụ công nghệ số, gói nâng cấp bản quyền và tài khoản dịch vụ phần mềm cung cấp trực
          tuyến trên nền tảng PhoStore.
        </p>

        {/* 1. Phương thức cung cấp */}
        <section id="pham-vi-dich-vu" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Phương thức cung cấp dịch vụ trực tuyến trên nền tảng
          </h2>
          <p>
            Các dịch vụ tại PhoStore thuộc nhóm <strong>dịch vụ số cung cấp và kích hoạt trực tuyến</strong>{' '}
            (không áp dụng hình thức đặt lịch đến địa điểm cung cấp dịch vụ vật lý). Sau khi đơn
            hàng thanh toán thành công, dịch vụ được cung ứng theo một trong hai hình thức ghi rõ
            trên trang chi tiết từng gói:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Cấp thông tin truy cập / gói kích hoạt tức thì trên hệ thống:</strong> Thông
              tin sử dụng dịch vụ hiển thị trực tiếp trong trang chi tiết đơn hàng tại{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng &amp; Bản quyền
              </Link>{' '}
              trong vòng 05 giây – 03 phút.
            </li>
            <li>
              <strong>Nâng cấp trực tiếp trên tài khoản chính chủ của người mua:</strong> Kỹ thuật
              viên thực hiện kích hoạt gói dịch vụ vào đúng địa chỉ Email/Username người mua đã cung
              cấp khi đặt hàng (thời gian hoàn tất dự kiến từ 15 phút đến tối đa 24 giờ).
            </li>
          </ul>
        </section>

        {/* 2. Thời hạn sử dụng, thiết bị phù hợp, số lượng thiết bị đồng thời */}
        <section id="thoi-han-thiet-bi" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Thời hạn sử dụng dịch vụ, loại thiết bị phù hợp và số lượng thiết bị đồng thời
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Thời hạn sử dụng dịch vụ:</strong> Được tính theo đúng chu kỳ của gói dịch vụ
              mà người mua lựa chọn (ví dụ: 01 tháng, 03 tháng, 06 tháng, 12 tháng hoặc theo thời
              hạn bản quyền cụ thể) kể từ thời điểm đơn hàng được kích hoạt và chuyển sang trạng
              thái <em>&ldquo;Đã giao hàng&rdquo;</em>. Thời hạn chi tiết luôn hiển thị rõ trên tên
              gói và phần mô tả sản phẩm trước khi thanh toán.
            </li>
            <li>
              <strong>Loại thiết bị điện tử phù hợp:</strong> Tương thích với máy tính cá nhân
              (Windows, macOS, Linux), điện thoại thông minh và máy tính bảng (iOS, Android) có kết
              nối Internet và trình duyệt web hoặc ứng dụng chính thức của nhà phát triển phần mềm
              tương ứng. Yêu cầu hệ điều hành hoặc phần mềm đặc thù (nếu có) được ghi chi tiết tại
              trang sản phẩm.
            </li>
            <li>
              <strong>Số lượng thiết bị được phép sử dụng đồng thời:</strong>
              <ul className="list-disc pl-5 pt-1 space-y-1 text-slate-600">
                <li>
                  Đối với <strong>gói nâng cấp chính chủ / tài khoản riêng</strong>: Số lượng thiết
                  bị đăng nhập đồng thời tuân theo giới hạn tiêu chuẩn công bố bởi nhà phát triển
                  gốc (thường từ 01 đến 05 thiết bị tùy gói phần mềm).
                </li>
                <li>
                  Đối với <strong>gói tài khoản cấp phát theo suất/slot</strong>: Áp dụng giới hạn{' '}
                  <strong>01 thiết bị sử dụng đồng thời</strong> (hoặc số thiết bị cụ thể được ghi
                  rõ trong mục thông số kỹ thuật của trang chi tiết dịch vụ).
                </li>
              </ul>
            </li>
          </ul>
        </section>

        {/* 3. Cách sử dụng & tính năng chính */}
        <section id="cach-su-dung-tinh-nang" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Mô tả cách sử dụng dịch vụ và các tính năng chính
          </h2>
          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900">3.1. Các tính năng chính của dịch vụ:</h3>
            <p>
              Mỗi gói dịch vụ cung cấp đầy đủ các tính năng chuyên biệt của phiên bản bản quyền
              tương ứng (ví dụ: quyền truy cập công cụ AI, công cụ lập trình IDE, lưu trữ đám mây,
              tiện ích hỗ trợ phát triển phần mềm) đúng như danh mục tính năng niêm yết công khai
              tại tab <em>&ldquo;Mô tả sản phẩm&rdquo;</em> trên trang chi tiết từng gói.
            </p>
          </div>
          <div className="space-y-2 pt-1">
            <h3 className="font-semibold text-slate-900">3.2. Cách thức sử dụng dịch vụ:</h3>
            <ol className="list-decimal pl-5 space-y-1.5 text-slate-600">
              <li>
                Đăng nhập tài khoản PhoStore và mở đơn hàng đã hoàn tất tại{' '}
                <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                  Đơn hàng &amp; Bản quyền
                </Link>
                .
              </li>
              <li>
                Đọc phần <em>&ldquo;Hướng dẫn sử dụng&rdquo;</em> đính kèm trực tiếp trên đơn hàng
                (bao gồm liên kết đăng nhập, cách nhập mã kích hoạt hoặc xác nhận lời mời nâng cấp).
              </li>
              <li>
                Đăng nhập và kiểm tra trạng thái gói bản quyền trên ứng dụng/nền tảng chính thức của
                nhà cung cấp dịch vụ. Người mua có thể xem thêm hướng dẫn trực quan tại{' '}
                <Link href="/guide/purchase" className="text-brand-700 font-semibold hover:underline">
                  Hướng dẫn mua hàng &amp; nhận sản phẩm
                </Link>
                .
              </li>
            </ol>
          </div>
        </section>

        {/* 4. Hạn chế trong quá trình sử dụng */}
        <section id="han-che-su-dung" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Thông báo về các hạn chế trong quá trình sử dụng dịch vụ
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Giới hạn hạn mức sử dụng (Quota / Rate Limit):</strong> Một số công cụ AI hoặc
              dịch vụ đám mây áp dụng giới hạn lượt truy vấn, dung lượng lưu trữ hoặc số lượt tạo
              nội dung theo chính sách công bằng sử dụng (Fair Use Policy) của nhà phát triển gốc.
            </li>
            <li>
              <strong>Hạn chế chia sẻ và thay đổi thông tin định danh:</strong> Người mua không được
              chia sẻ tài khoản quá số lượng thiết bị cho phép, không sử dụng công cụ tự động hóa
              trái phép gây vượt ngưỡng hệ thống và không tự ý thay đổi email/mật khẩu đối với các
              gói tài khoản cấp phát có quy định cố định thông tin đăng nhập.
            </li>
            <li>
              <strong>Phụ thuộc hạ tầng mạng và bảo trì của nhà phát triển gốc:</strong> Chất lượng
              kết nối có thể bị ảnh hưởng tạm thời khi đường truyền Internet của người mua gián đoạn
              hoặc khi nhà cung cấp nền tảng gốc thực hiện bảo trì định kỳ.
            </li>
          </ul>
        </section>

        {/* 5. Hỗ trợ kỹ thuật & bảo hành */}
        <section id="ho-tro-bao-hanh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Hỗ trợ kỹ thuật và bảo hành trong thời gian sử dụng dịch vụ
          </h2>
          <p>
            Trong suốt thời hạn bảo hành công bố trên từng gói dịch vụ, nếu phát sinh lỗi kỹ thuật
            không xuất phát từ vi phạm của người mua, PhoStore chịu trách nhiệm hỗ trợ khắc phục,
            cấp đổi thay thế hoặc xử lý chấm dứt dịch vụ và hoàn tiền theo{' '}
            <Link href="/policies/warranty" className="text-brand-700 font-semibold hover:underline">
              Chính sách bảo hành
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
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
