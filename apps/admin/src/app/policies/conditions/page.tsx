import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Các điều kiện hoặc hạn chế trong việc cung cấp hàng hóa hoặc dịch vụ | PhoStore',
  description:
    'Quy định công khai về điều kiện giao dịch, giới hạn thời gian cung cấp, phạm vi địa lý áp dụng, giới hạn số lượng và các trường hợp từ chối cung ứng theo Điều 9 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'dieu-kien-nguoi-mua', title: '1. Điều kiện đối với người mua khi đặt hàng' },
  { id: 'gioi-han-thoi-gian', title: '2. Giới hạn về thời gian cung cấp hàng hóa, dịch vụ' },
  { id: 'gioi-han-dia-ly', title: '3. Giới hạn về phạm vi địa lý và khu vực sử dụng' },
  { id: 'gioi-han-so-luong-ky-thuat', title: '4. Giới hạn về số lượng, tồn kho và yêu cầu kỹ thuật' },
  { id: 'truong-hop-tu-choi-cam-ket', title: '5. Trường hợp từ chối cung ứng và cam kết không kinh doanh hàng cấm' },
];

export default function ConditionsPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 9 • Nghị định 248/2026/NĐ-CP"
      title="Các điều kiện hoặc hạn chế trong việc cung cấp hàng hóa hoặc dịch vụ"
      description="Công khai rõ ràng các điều kiện giao dịch, giới hạn về thời gian cung cấp, phạm vi địa lý, số lượng đặt mua và các trường hợp tạm dừng/từ chối cung ứng trên nền tảng PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Các điều kiện và hạn chế dưới đây được công bố công khai theo{' '}
          <strong>Điều 9 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> để người mua nắm rõ
          trước khi đặt hàng hóa số hoặc dịch vụ trên nền tảng PhoStore.
        </p>

        {/* 1. Điều kiện đối với người mua */}
        <section id="dieu-kien-nguoi-mua" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Điều kiện đối với người mua khi đặt hàng
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              Người mua có đầy đủ năng lực hành vi dân sự theo quy định pháp luật Việt Nam (hoặc có
              sự đồng ý của người đại diện theo pháp luật theo quy định) và sử dụng tài khoản đăng
              nhập hợp lệ trên website PhoStore (Email/Mật khẩu, Google OAuth hoặc Telegram Bot đã
              liên kết).
            </li>
            <li>
              Đối với các gói dịch vụ yêu cầu thông tin đầu vào (ví dụ: địa chỉ Email hoặc Username
              để nâng cấp gói chính chủ), người mua phải cung cấp chính xác thông tin trước khi xác
              nhận đơn hàng. PhoStore <strong>không bao giờ yêu cầu</strong> mật khẩu email cá nhân
              hoặc mã OTP bảo mật của người mua.
            </li>
            <li>
              Người mua hoàn tất thanh toán hợp lệ bằng Đồng Việt Nam (VND) theo đúng số tiền và
              thời hạn hiệu lực của phiên thanh toán.
            </li>
          </ul>
        </section>

        {/* 2. Giới hạn về thời gian cung cấp */}
        <section id="gioi-han-thoi-gian" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Giới hạn về thời gian cung cấp hàng hóa, dịch vụ
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Đặt hàng và bàn giao tự động:</strong> Hệ thống tiếp nhận đơn hàng, xác nhận
              thanh toán VietQR/Số dư ví và bàn giao các sản phẩm có sẵn trong kho tự động liên tục{' '}
              <strong>24/7</strong> (tất cả các ngày trong tuần, kể cả ngày nghỉ và ngày lễ).
            </li>
            <li>
              <strong>Xử lý thủ công và hỗ trợ trực tiếp:</strong> Đối với các gói dịch vụ cần thao
              tác kích hoạt kỹ thuật từ kỹ thuật viên hoặc hỗ trợ trực tiếp, khung giờ xử lý chính
              thức là <strong>08:00 – 22:00 hàng ngày</strong>. Các đơn cần xử lý thủ công phát sinh
              sau 22:00 sẽ được tiếp nhận vào hàng đợi và ưu tiên xử lý ngay từ 08:00 sáng hôm sau
              (tổng thời gian hoàn tất tối đa không quá 24 giờ).
            </li>
            <li>
              <strong>Thời hạn hiệu lực của phiên thanh toán:</strong> Mỗi mã VietQR có hiệu lực
              trong vòng <strong>15 phút</strong> kể từ thời điểm tạo đơn; quá thời hạn này hệ thống
              tự động hủy mã thanh toán cũ.
            </li>
          </ul>
        </section>

        {/* 3. Giới hạn về phạm vi địa lý */}
        <section id="gioi-han-dia-ly" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Giới hạn về phạm vi địa lý và khu vực sử dụng
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Phạm vi cung cấp của nền tảng:</strong> Cung cấp trực tuyến trên toàn lãnh thổ
              nước Cộng hòa Xã hội Chủ nghĩa Việt Nam thông qua Internet, hỗ trợ thanh toán nội địa
              bằng VND qua mạng lưới ngân hàng Việt Nam (Napas VietQR).
            </li>
            <li>
              <strong>Giới hạn vùng của nhà phát triển gốc (nếu có):</strong> Một số mã bản quyền
              hoặc gói dịch vụ phần mềm có thể chịu giới hạn vùng lãnh thổ kích hoạt hoặc chính sách
              IP từ nhà cung cấp quốc tế. Mọi giới hạn vùng cụ thể (nếu có) đều được công bố rõ ngay
              tại trang chi tiết từng sản phẩm trước khi người mua đặt mua.
            </li>
          </ul>
        </section>

        {/* 4. Giới hạn về số lượng và tồn kho */}
        <section id="gioi-han-so-luong-ky-thuat" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Giới hạn về số lượng, tồn kho và yêu cầu kỹ thuật
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              Số lượng tối đa cho mỗi đơn hàng bị giới hạn theo số lượng tồn kho khả dụng tại thời
              điểm đặt hàng. Một số gói dịch vụ nâng cấp trực tiếp trên tài khoản chính chủ áp dụng
              cố định <strong>01 gói/đơn hàng</strong> để đảm bảo độ chính xác khi kích hoạt.
            </li>
            <li>
              Trạng thái tồn kho (<em>Còn hàng</em>, <em>Tạm hết hàng</em>, <em>Kiểm tra khi đặt</em>)
              được hiển thị công khai trên danh mục và trang chi tiết sản phẩm.
            </li>
          </ul>
        </section>

        {/* 5. Từ chối cung ứng & cam kết hàng cấm */}
        <section id="truong-hop-tu-choi-cam-ket" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Trường hợp từ chối cung ứng và cam kết không kinh doanh hàng cấm
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Trường hợp tạm dừng hoặc từ chối cung ứng:</strong> PhoStore có quyền tạm dừng
              khởi tạo đơn hoặc từ chối cung ứng khi: (i) sản phẩm tạm hết tồn kho hoặc không thể xác
              minh tồn kho từ nguồn cung; (ii) giá đầu vào biến động bất thường vượt ngưỡng an toàn
              trước khi đơn được thanh toán; (iii) phát hiện hành vi gian lận, giả mạo thanh toán
              hoặc lạm dụng hệ thống.
            </li>
            <li>
              <strong>Cam kết không cung cấp hàng hóa, dịch vụ cấm:</strong> PhoStore cam kết{' '}
              <strong>không kinh doanh</strong> phần mềm bẻ khóa (crack), mã độc, công cụ xâm nhập
              trái phép, dữ liệu cá nhân thu thập trái phép hay bất kỳ hàng hóa, dịch vụ nào thuộc
              danh mục cấm theo quy định pháp luật Việt Nam.
            </li>
          </ul>
          <p>
            Các thông tin về phạm vi sử dụng thiết bị cụ thể đối với dịch vụ được công bố thêm tại{' '}
            <Link
              href="/policies/service-delivery"
              className="text-brand-700 font-semibold hover:underline"
            >
              Chính sách về phương thức cung cấp dịch vụ (Điều 15)
            </Link>
            .
          </p>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
