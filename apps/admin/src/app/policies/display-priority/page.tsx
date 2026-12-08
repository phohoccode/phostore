import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';

export const metadata: Metadata = {
  title: 'Chính sách về ưu tiên hiển thị | PhoStore',
  description:
    'Công khai các tiêu chí chính trong việc tìm kiếm, sắp xếp, hiển thị hàng hóa, dịch vụ và cách người mua tự tùy chọn tiêu chí hiển thị theo Điều 11 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'nguyen-tac-minh-bach', title: '1. Nguyên tắc minh bạch hiển thị trên PhoStore' },
  { id: 'tieu-chi-hien-thi', title: '2. Các tiêu chí chính được sử dụng để hiển thị và sắp xếp' },
  { id: 'khong-quang-cao-tra-phi', title: '3. Cam kết không sử dụng cơ chế trả phí để ưu tiên hiển thị' },
  { id: 'huong-dan-tuy-chon', title: '4. Hướng dẫn người mua tự lựa chọn và tùy chỉnh tiêu chí hiển thị' },
];

export default function DisplayPriorityPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 11 • Nghị định 248/2026/NĐ-CP"
      title="Chính sách về ưu tiên hiển thị"
      description="Công khai minh bạch các tiêu chí sắp xếp, lọc tìm kiếm hàng hóa, dịch vụ trên nền tảng PhoStore và hướng dẫn người mua chủ động tùy chọn cách hiển thị."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Chính sách về ưu tiên hiển thị này được công bố theo{' '}
          <strong>Điều 11 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> nhằm đảm bảo tính minh
          bạch, trung thực trong việc hiển thị danh sách hàng hóa số và dịch vụ đến người mua trên
          nền tảng PhoStore.
        </p>

        {/* 1. Nguyên tắc minh bạch */}
        <section id="nguyen-tac-minh-bach" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Nguyên tắc minh bạch hiển thị trên PhoStore
          </h2>
          <p>
            PhoStore là nền tảng thương mại điện tử kinh doanh trực tiếp các sản phẩm số và dịch vụ
            do chủ quản nền tảng trực tiếp quản lý. Toàn bộ sản phẩm/dịch vụ đủ điều kiện kinh doanh
            và đang hoạt động đều được hiển thị công khai trên{' '}
            <Link href="/products" className="text-brand-700 font-semibold hover:underline">
              Danh mục sản phẩm
            </Link>{' '}
            dựa trên các tiêu chí kỹ thuật khách quan, không sử dụng thuật toán cá nhân hóa ẩn để
            che giấu hay phân biệt giá giữa các người mua.
          </p>
        </section>

        {/* 2. Các tiêu chí chính */}
        <section id="tieu-chi-hien-thi" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Các tiêu chí chính được sử dụng để hiển thị và sắp xếp
          </h2>
          <p>
            Khi người mua truy cập trang chủ hoặc trang danh mục sản phẩm, hệ thống áp dụng các tiêu
            chí hiển thị rõ ràng sau đây:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Thứ tự hiển thị mặc định (Mới nhất):</strong> Các sản phẩm và dịch vụ được
              sắp xếp theo thời điểm cập nhật/đăng bán mới nhất trên hệ thống nhằm giúp người mua
              tiếp cận nhanh các phiên bản phần mềm và gói dịch vụ mới cập nhật.
            </li>
            <li>
              <strong>Mức độ phù hợp với từ khóa tìm kiếm:</strong> Khi người mua nhập từ khóa vào ô
              tìm kiếm, hệ thống lọc và hiển thị các sản phẩm/dịch vụ có tên sản phẩm hoặc mô tả khớp
              với từ khóa người mua đã nhập.
            </li>
            <li>
              <strong>Nhóm danh mục sản phẩm:</strong> Phân loại theo danh mục kỹ thuật (ví dụ: Công
              cụ AI, Công cụ lập trình, Tài khoản bản quyền, Tài nguyên số) do chủ quản nền tảng
              phân nhóm để người mua dễ tra cứu.
            </li>
            <li>
              <strong>Trạng thái tồn kho sẵn có:</strong> Phân biệt rõ sản phẩm <em>Còn hàng</em>,{' '}
              <em>Tạm hết hàng</em> hoặc <em>Kiểm tra khi đặt</em> giúp người mua ưu tiên lựa chọn
              các gói có thể bàn giao ngay.
            </li>
            <li>
              <strong>Mức giá bán niêm yết:</strong> Cho phép sắp xếp trực tiếp theo đơn giá từ
              thấp đến cao hoặc từ cao đến thấp bằng Đồng Việt Nam (VND).
            </li>
            <li>
              <strong>Khu vực sản phẩm nổi bật tại Trang chủ:</strong> Giới thiệu các gói sản phẩm
              tiêu biểu thuộc từng danh mục chính của PhoStore để người mua tham khảo nhanh; người
              mua có thể bấm <em>&ldquo;Xem tất cả&rdquo;</em> để duyệt toàn bộ danh mục đầy đủ.
            </li>
          </ul>
        </section>

        {/* 3. Không có quảng cáo trả phí ưu tiên hiển thị */}
        <section id="khong-quang-cao-tra-phi" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Cam kết không sử dụng cơ chế trả phí để ưu tiên hiển thị
          </h2>
          <div className="rounded-none border-l-2 border-emerald-500 bg-emerald-50/60 p-4 space-y-1.5">
            <span className="font-bold text-emerald-950 block">Không có sản phẩm tài trợ / quảng cáo trả phí:</span>
            <p className="text-xs text-emerald-900 leading-relaxed">
              Do PhoStore là nền tảng kinh doanh trực tiếp (không phải sàn giao dịch nhiều người bán),
              nền tảng <strong>không bán vị trí quảng cáo</strong>, không thu phí đẩy hiển thị của
              bên thứ ba và không sử dụng lịch sử tìm kiếm cá nhân để điều chỉnh giá bán.
            </p>
          </div>
        </section>

        {/* 4. Hướng dẫn người mua tự tùy chọn */}
        <section id="huong-dan-tuy-chon" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Hướng dẫn người mua tự lựa chọn và tùy chỉnh tiêu chí hiển thị
          </h2>
          <p>
            Tại thanh công cụ bộ lọc trên trang{' '}
            <Link href="/products" className="text-brand-700 font-semibold hover:underline">
              Danh mục sản phẩm
            </Link>
            , người mua có toàn quyền chủ động tùy chỉnh kết quả hiển thị theo nhu cầu bằng các thao
            tác trực tiếp:
          </p>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Tìm kiếm theo từ khóa:</strong> Nhập tên công cụ, phần mềm hoặc từ khóa mong
              muốn vào ô tìm kiếm để lọc đúng sản phẩm phù hợp.
            </li>
            <li>
              <strong>Chọn danh mục:</strong> Nhấn chọn danh mục cụ thể để chỉ hiển thị sản phẩm
              trong nhóm nhu cầu quan tâm.
            </li>
            <li>
              <strong>Lọc theo trạng thái tồn kho:</strong> Chọn bộ lọc <em>Tất cả trạng thái</em>,{' '}
              <em>Còn hàng</em>, <em>Tạm hết hàng</em> hoặc <em>Kiểm tra khi đặt</em>.
            </li>
            <li>
              <strong>Tùy chọn thứ tự sắp xếp:</strong> Chọn một trong các tùy chọn sắp xếp công
              khai: <em>Mới nhất</em>, <em>Giá: Thấp đến cao</em> hoặc <em>Giá: Cao đến thấp</em>.
              Danh sách kết quả sẽ cập nhật ngay lập tức theo đúng lựa chọn của người mua.
            </li>
          </ol>
        </section>
      </div>
    </PolicyLayout>
  );
}
