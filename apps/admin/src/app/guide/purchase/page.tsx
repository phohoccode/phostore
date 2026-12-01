import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ShoppingBag,
  CreditCard,
  QrCode,
  Download,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Send,
} from 'lucide-react';
import { PolicyLayout } from '@/components/policy/policy-layout';

export const metadata: Metadata = {
  title: 'Hướng dẫn mua hàng & nhận sản phẩm số | PhoStore',
  description:
    'Hướng dẫn chi tiết quy trình đặt hàng, thanh toán chuyển khoản quét mã VietQR tự động và tiếp nhận tệp tin bản quyền (.ZIP) tại PhoStore.',
};

const TOC = [
  { id: 'tong-quan-quy-trinh', title: '1. Tổng quan quy trình mua hàng nhanh' },
  { id: 'buoc-1-chon-san-pham', title: '2. Bước 1: Chọn sản phẩm & Xem mô tả' },
  { id: 'buoc-2-gio-hang', title: '3. Bước 2: Giỏ hàng & Kiểm tra đơn hàng' },
  { id: 'buoc-3-thanh-toan-vietqr', title: '4. Bước 3: Quét mã VietQR chuyển khoản 24/7' },
  { id: 'buoc-4-nhan-tai-nguyen', title: '5. Bước 4: Nhận bản quyền & Tải gói tệp tin (.ZIP)' },
  { id: 'buoc-5-quan-ly-don-hang', title: '6. Bước 5: Quản lý bản quyền tại Khu vực khách hàng' },
  { id: 'nhung-luu-y-quan-trong', title: '7. Những lưu ý quan trọng khi mua hàng' },
];

export default function PurchaseGuidePage() {
  return (
    <PolicyLayout
      badge="Cẩm nang khách hàng"
      title="Hướng dẫn mua hàng & nhận sản phẩm"
      description="Hướng dẫn chi tiết từng bước đặt mua tài nguyên bản quyền số, thanh toán VietQR tự động và tiếp nhận sản phẩm tại PhoStore."
      lastUpdated="01/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="tong-quan-quy-trinh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Tổng quan quy trình mua hàng nhanh
          </h2>
          <p>
            PhoStore áp dụng quy trình mua sắm số hóa hoàn toàn tự động, giúp Quý khách tiếp nhận công cụ và tài nguyên lập trình chỉ trong vòng chưa đầy 1 phút:
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="rounded-none border border-slate-200 bg-slate-50/70 p-3 text-center space-y-1">
              <span className="flex h-7 w-7 items-center justify-center rounded-none bg-brand-500 font-bold text-white text-xs mx-auto">
                1
              </span>
              <span className="font-semibold text-xs text-slate-800 block">Chọn sản phẩm</span>
              <span className="text-[11px] text-slate-500">Xem thông số & mô tả</span>
            </div>
            <div className="rounded-none border border-slate-200 bg-slate-50/70 p-3 text-center space-y-1">
              <span className="flex h-7 w-7 items-center justify-center rounded-none bg-brand-500 font-bold text-white text-xs mx-auto">
                2
              </span>
              <span className="font-semibold text-xs text-slate-800 block">Tạo mã VietQR</span>
              <span className="text-[11px] text-slate-500">Báo giá cố định 0 ₫ phí</span>
            </div>
            <div className="rounded-none border border-slate-200 bg-slate-50/70 p-3 text-center space-y-1">
              <span className="flex h-7 w-7 items-center justify-center rounded-none bg-brand-500 font-bold text-white text-xs mx-auto">
                3
              </span>
              <span className="font-semibold text-xs text-slate-800 block">Quét mã Banking</span>
              <span className="text-[11px] text-slate-500">Tự động nhận diện 24/7</span>
            </div>
            <div className="rounded-none border border-slate-200 bg-slate-50/70 p-3 text-center space-y-1">
              <span className="flex h-7 w-7 items-center justify-center rounded-none bg-brand-500 font-bold text-white text-xs mx-auto">
                4
              </span>
              <span className="font-semibold text-xs text-slate-800 block">Nhận hàng ngay</span>
              <span className="text-[11px] text-slate-500">Tải ZIP & xem license</span>
            </div>
          </div>
        </section>

        {/* Section 2 */}
        <section id="buoc-1-chon-san-pham" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Bước 1: Chọn sản phẩm & Xem mô tả
          </h2>
          <p>
            Quý khách truy cập trang{' '}
            <Link href="/products" className="text-brand-700 font-semibold hover:underline">
              Danh mục sản phẩm
            </Link>{' '}
            để duyệt các sản phẩm theo danh mục hoặc sắp xếp theo mức độ phổ biến.
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>Đọc kỹ tab <strong>Mô tả sản phẩm</strong> để nắm bắt định dạng tệp tin, tính năng hỗ trợ và phạm vi kỹ thuật.</li>
            <li>Kiểm tra tab <strong>Chính sách bảo hành</strong> để nắm bắt thời hạn và điều kiện hỗ trợ của gói bản quyền.</li>
            <li>Bấm nút <strong>&ldquo;Mua ngay&rdquo;</strong> để chuyển tới trang thanh toán, hoặc bấm <strong>&ldquo;Thêm vào giỏ&rdquo;</strong> nếu muốn mua thêm sản phẩm khác.</li>
          </ul>
        </section>

        {/* Section 3 */}
        <section id="buoc-2-gio-hang" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Bước 2: Giỏ hàng & Kiểm tra đơn hàng
          </h2>
          <p>
            Tại trang{' '}
            <Link href="/cart" className="text-brand-700 font-semibold hover:underline">
              Giỏ hàng
            </Link>
            , Quý khách kiểm tra số lượng và đơn giá niêm yết.
          </p>
          <p>
            Hệ thống luôn cập nhật đúng giá mới nhất tại thời điểm đặt mua. Quý khách bấm nút <strong>&ldquo;Thanh toán sản phẩm này&rdquo;</strong> để sang bước xác nhận thanh toán.
          </p>
        </section>

        {/* Section 4 */}
        <section id="buoc-3-thanh-toan-vietqr" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Bước 3: Quét mã VietQR chuyển khoản 24/7
          </h2>
          <p>Tại trang thanh toán, Quý khách nhấn <strong>&ldquo;Tạo mã thanh toán VietQR&rdquo;</strong>:</p>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>Màn hình hiển thị mã QR có sẵn số tiền chính xác và nội dung chuyển khoản tương ứng với mã đơn hàng.</li>
            <li>Quý khách mở ứng dụng ngân hàng (Mobile Banking) trên điện thoại và chọn chức năng <strong>Quét mã QR</strong>.</li>
            <li>Kiểm tra tên chủ tài khoản và số tiền trùng khớp với màn hình máy tính, sau đó xác nhận chuyển khoản.</li>
            <li>Hệ thống payOS sẽ nhận tín hiệu và tự động cập nhật trạng thái đơn hàng trong vòng 5 - 15 giây.</li>
          </ol>
        </section>

        {/* Section 5 */}
        <section id="buoc-4-nhan-tai-nguyen" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Bước 4: Nhận bản quyền & Tải gói tệp tin (.ZIP)
          </h2>
          <p>Ngay sau khi giao dịch thành công, màn hình sẽ hiển thị trạng thái bàn giao:</p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Gói tệp tin (.ZIP):</strong> Nhấn nút <strong>&ldquo;Tải xuống ZIP&rdquo;</strong> màu xanh lá để lưu tệp tin bản quyền về máy.
            </li>
            <li>
              <strong>Thông tin tài khoản / Key bản quyền:</strong> Được hiển thị rõ ràng từng dòng kèm nút sao chép nhanh một chạm.
            </li>
            <li>
              <strong>Hướng dẫn sử dụng:</strong> Xem chi tiết hướng dẫn nhập key hoặc cấu hình công cụ trong mục <strong>&ldquo;Hướng dẫn sử dụng&rdquo;</strong> ngay bên dưới.
            </li>
          </ul>
        </section>

        {/* Section 6 */}
        <section id="buoc-5-quan-ly-don-hang" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            6. Bước 5: Quản lý bản quyền tại Khu vực khách hàng
          </h2>
          <p>
            Đơn hàng Quý khách đã mua được lưu trữ tối thiểu <strong>03 năm</strong> kể từ ngày giao
            dịch phát sinh theo{' '}
            <Link href="/policies/privacy" className="text-brand-700 font-semibold hover:underline">
              Chính sách bảo mật
            </Link>
            . Quý khách có thể đăng nhập bằng email hoặc Google để:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>Truy cập trang <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">Lịch sử đơn hàng & Bản quyền</Link> để tra cứu lại thông tin kích hoạt.</li>
            <li>Tải lại gói tệp ZIP bất kỳ lúc nào khi cần khôi phục lại máy tính.</li>
            <li>Liên kết tài khoản với Telegram Bot để nhận thông báo tự động.</li>
          </ul>
        </section>

        {/* Section 7 */}
        <section id="nhung-luu-y-quan-trong" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            7. Những lưu ý quan trọng khi mua hàng
          </h2>
          <div className="rounded-none border-l-2 border-amber-500 bg-amber-50/70 p-4 space-y-2 text-xs text-amber-950">
            <span className="font-bold block">Để đảm bảo quyền lợi tối đa:</span>
            <ul className="list-disc pl-4 space-y-1 text-amber-900">
              <li>Không sửa đổi nội dung chuyển khoản khi thực hiện thanh toán ngân hàng.</li>
              <li>Chủ động tải và lưu trữ an toàn các tệp tin bản quyền về máy cá nhân ngay sau khi nhận hàng.</li>
              <li>Nếu cần hỗ trợ gấp hoặc gặp bất kỳ khó khăn nào, hãy nhắn tin ngay cho hỗ trợ viên qua Telegram @phohoccode.</li>
            </ul>
          </div>
        </section>
      </div>
    </PolicyLayout>
  );
}
