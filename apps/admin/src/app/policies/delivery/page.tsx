import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách giao hàng | PhoStore',
  description:
    'Quy định về phương thức bàn giao hàng hóa số trực tuyến, thời hạn ước tính giao hàng, giới hạn địa lý và chính sách kiểm tra khi nhận hàng theo Điều 13 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'phuong-thuc-giao-hang', title: '1. Phương thức giao hàng điện tử trực tuyến' },
  { id: 'thoi-han-uoc-tinh', title: '2. Thời hạn ước tính cho việc giao hàng' },
  { id: 'gioi-han-dia-ly', title: '3. Giới hạn về mặt địa lý cho việc giao hàng' },
  { id: 'chinh-sach-kiem-hang', title: '4. Chính sách kiểm tra hàng hóa số khi tiếp nhận' },
  { id: 'xu-ly-su-co-giao-hang', title: '5. Trách nhiệm xử lý khi giao hàng chậm trễ hoặc gián đoạn' },
];

export default function DeliveryPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 13 • Nghị định 248/2026/NĐ-CP"
      title="Chính sách giao hàng"
      description="Quy định công khai về phương thức giao nhận hàng hóa số trực tuyến, thời hạn ước tính, giới hạn địa lý và chính sách kiểm tra khi nhận tại nền tảng PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Chính sách giao hàng này được xây dựng và công bố theo{' '}
          <strong>Điều 13 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> áp dụng đối với các
          sản phẩm số (tệp tin dữ liệu <code>.ZIP</code>, mã bản quyền kích hoạt, tài nguyên lập
          trình) kinh doanh trực tiếp trên nền tảng PhoStore.
        </p>

        {/* 1. Phương thức giao hàng */}
        <section id="phuong-thuc-giao-hang" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Phương thức giao hàng điện tử trực tuyến
          </h2>
          <div className="rounded-none border-l-2 border-blue-500 bg-blue-50/60 p-4 space-y-1.5">
            <span className="font-bold text-blue-950 block">Giao nhận hoàn toàn bằng phương thức điện tử (Phí giao hàng: 0 ₫):</span>
            <p className="text-xs text-blue-900 leading-relaxed">
              Toàn bộ sản phẩm trên PhoStore là hàng hóa số được bàn giao trực tuyến ngay trên hệ
              thống của nền tảng. PhoStore không kinh doanh hàng hóa vật lý và không phát sinh hoạt
              động giao nhận qua đơn vị bưu chính/vận chuyển vật lý.
            </p>
          </div>
          <p>Sau khi thanh toán được xác nhận thành công, hàng hóa số được bàn giao qua các kênh sau:</p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Hiển thị trực tiếp tại trang chi tiết đơn hàng:</strong> Mã bản quyền, thông
              tin kích hoạt và hướng dẫn sử dụng được hiển thị ngay trên giao diện tài khoản của
              người mua.
            </li>
            <li>
              <strong>Tải gói tệp tin bảo mật (<code>.ZIP</code>):</strong> Đối với tài nguyên dạng
              tệp tin, hệ thống cung cấp nút tải xuống trực tiếp trong phiên đăng nhập hợp lệ của
              chính người mua tại{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng &amp; Bản quyền
              </Link>
              .
            </li>
            <li>
              <strong>Thông báo đồng bộ qua Telegram Bot:</strong> Nếu người mua đã liên kết tài
              khoản Telegram, hệ thống gửi kèm thông báo xác nhận và thông tin tóm tắt bàn giao đơn
              hàng.
            </li>
          </ul>
        </section>

        {/* 2. Thời hạn ước tính */}
        <section id="thoi-han-uoc-tinh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Thời hạn ước tính cho việc giao hàng
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Sản phẩm có sẵn trong kho tự động:</strong> Bàn giao tự động 24/7 trong thời
              gian ước tính từ <strong>05 giây đến 03 phút</strong> kể từ thời điểm hệ thống xác
              nhận thanh toán thành công.
            </li>
            <li>
              <strong>Sản phẩm cần xử lý kỹ thuật / xác nhận từ đối tác:</strong> Thời hạn ước tính
              từ <strong>15 phút đến tối đa 24 giờ</strong> kể từ khi thanh toán thành công. Thời
              gian dự kiến cụ thể được thông báo rõ trên trang chi tiết sản phẩm và gửi tới người
              mua qua Email hoặc Telegram.
            </li>
          </ul>
        </section>

        {/* 3. Giới hạn địa lý */}
        <section id="gioi-han-dia-ly" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Giới hạn về mặt địa lý cho việc giao hàng
          </h2>
          <p>
            Việc bàn giao hàng hóa số được thực hiện trực tuyến trên toàn lãnh thổ Việt Nam (không
            giới hạn tỉnh/thành phố) miễn là người mua có kết nối Internet và hoàn tất thanh toán
            bằng Đồng Việt Nam (VND). Đối với các mã bản quyền phần mềm có giới hạn vùng kích hoạt
            theo quy định của nhà phát triển gốc (nếu có), phạm vi khu vực áp dụng luôn được ghi rõ
            tại phần mô tả trang chi tiết từng sản phẩm trước khi người mua đặt hàng.
          </p>
        </section>

        {/* 4. Chính sách kiểm hàng */}
        <section id="chinh-sach-kiem-hang" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Chính sách kiểm tra hàng hóa số khi tiếp nhận
          </h2>
          <p>Ngay khi nhận được thông tin bàn giao hoặc tệp tin tải về, người mua thực hiện kiểm tra theo các bước:</p>
          <ol className="list-decimal pl-5 space-y-1.5 text-slate-600">
            <li>
              Đối chiếu đúng tên gói sản phẩm, số lượng, định dạng tệp tin (<code>.ZIP</code>) và
              thông số kỹ thuật so với đơn đặt hàng.
            </li>
            <li>
              Kiểm tra khả năng giải nén tệp tin, tính hợp lệ của mã bản quyền hoặc thông tin kích
              hoạt theo hướng dẫn đính kèm trên trang chi tiết đơn hàng.
            </li>
            <li>
              Lưu trữ bản sao dự phòng trên thiết bị cá nhân. Ngoài ra, lịch sử đơn hàng và liên kết
              tải tệp vẫn được lưu giữ trên tài khoản PhoStore tối thiểu <strong>03 năm</strong> kể
              từ ngày giao dịch.
            </li>
            <li>
              Nếu phát hiện tệp tin lỗi, mã kích hoạt không hợp lệ hoặc sai khác so với mô tả, người
              mua thông báo ngay cho bộ phận hỗ trợ để được đổi mới hoặc hoàn tiền 100% theo{' '}
              <Link href="/policies/refund" className="text-brand-700 font-semibold hover:underline">
                Chính sách về đổi trả hàng và hoàn tiền
              </Link>
              .
            </li>
          </ol>
        </section>

        {/* 5. Xử lý sự cố giao hàng */}
        <section id="xu-ly-su-co-giao-hang" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Trách nhiệm xử lý khi giao hàng chậm trễ hoặc gián đoạn
          </h2>
          <p>
            Trường hợp đơn hàng đã thanh toán thành công nhưng quá thời hạn ước tính mà chưa hoàn tất
            bàn giao do gián đoạn kỹ thuật hoặc hết kho nguồn:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              PhoStore có trách nhiệm chủ động thông báo tình trạng đơn hàng, nguyên nhân chậm trễ và
              thời gian khắc phục dự kiến cho người mua qua hệ thống đơn hàng, Email hoặc Telegram.
            </li>
            <li>
              Nếu PhoStore không thể bàn giao trong vòng <strong>24 giờ</strong> kể từ khi xác nhận
              thanh toán (hoặc người mua không đồng ý chờ đợi khi quá thời hạn cam kết), người mua
              có quyền hủy đơn và nhận hoàn trả <strong>100% số tiền đã thanh toán</strong> không
              mất bất kỳ chi phí nào.
            </li>
          </ul>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
