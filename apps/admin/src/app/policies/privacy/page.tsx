import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách bảo mật dữ liệu cá nhân | PhoStore',
  description:
    'Cam kết bảo vệ dữ liệu cá nhân của người tiêu dùng theo quy định tại Nghị định 13/2023/NĐ-CP và Luật Giao dịch điện tử.',
};

const TOC = [
  { id: 'nguyen-tac-chung', title: '1. Nguyên tắc chung & Căn cứ pháp lý' },
  { id: 'muc-dich-thu-thap', title: '2. Mục đích xử lý dữ liệu cá nhân' },
  { id: 'loai-du-lieu', title: '3. Loại dữ liệu cá nhân được thu thập' },
  { id: 'thoi-gian-luu-tru', title: '4. Thời gian & Phương thức lưu trữ' },
  { id: 'chia-se-thong-tin', title: '5. Các bên có thể tiếp cận dữ liệu' },
  { id: 'quyen-chu-the-du-lieu', title: '6. Quyền của chủ thể dữ liệu theo Nghị định 13' },
  { id: 'an-toan-thong-tin', title: '7. Biện pháp an toàn & Bảo vệ dữ liệu' },
  { id: 'thong-tin-lien-he', title: '8. Kênh tiếp nhận yêu cầu về dữ liệu' },
];

export default function PrivacyPolicyPage() {
  return (
    <PolicyLayout
      badge="Bảo vệ quyền riêng tư"
      title="Chính sách bảo mật dữ liệu cá nhân"
      description="Quy định về việc thu thập, xử lý và bảo vệ dữ liệu cá nhân của khách hàng trên hệ thống thương mại điện tử PhoStore theo Nghị định số 13/2023/NĐ-CP."
      lastUpdated="01/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        {/* Section 1 */}
        <section id="nguyen-tac-chung" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Nguyên tắc chung & Căn cứ pháp lý
          </h2>
          <p>
            PhoStore nhận thức sâu sắc tầm quan trọng của việc bảo vệ dữ liệu cá nhân và quyền riêng
            tư của người tiêu dùng. Chính sách này được thiết lập tuân thủ nghiêm ngặt các quy định tại:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>Nghị định số 13/2023/NĐ-CP của Chính phủ về bảo vệ dữ liệu cá nhân.</li>
            <li>Luật Giao dịch điện tử số 20/2023/QH15.</li>
            <li>Luật Bảo vệ quyền lợi người tiêu dùng số 19/2023/QH15.</li>
            <li>
              Nghị định số 52/2013/NĐ-CP và Nghị định số 85/2021/NĐ-CP về Thương mại điện tử.
            </li>
          </ul>
        </section>

        {/* Section 2 */}
        <section id="muc-dich-thu-thap" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Mục đích xử lý dữ liệu cá nhân
          </h2>
          <p>PhoStore chỉ thu thập và xử lý dữ liệu cá nhân cho các mục đích hợp pháp sau đây:</p>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Xử lý và bàn giao đơn hàng:</strong> Định danh đơn hàng, sinh mã thanh toán
              VietQR và cấp phát quyền tải tệp (.ZIP) hoặc bản quyền số.
            </li>
            <li>
              <strong>Quản lý tài khoản và hỗ trợ kỹ thuật:</strong> Giúp khách hàng đăng nhập, tra
              cứu lịch sử mua sắm, nhận thông báo cập nhật tài nguyên và giải đáp khiếu nại.
            </li>
            <li>
              <strong>Đồng bộ đa kênh an toàn:</strong> Cho phép khách hàng tùy chọn liên kết tài
              khoản giữa Website và Telegram Bot để nhận thông tin đơn hàng thuận tiện.
            </li>
            <li>
              <strong>Thực hiện nghĩa vụ lưu trữ:</strong> Lưu trữ hóa đơn và chứng từ giao dịch phục
              vụ công tác đối soát kế toán và giải quyết tranh chấp theo quy định pháp luật.
            </li>
          </ol>
        </section>

        {/* Section 3 */}
        <section id="loai-du-lieu" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Loại dữ liệu cá nhân được thu thập
          </h2>
          <p>
            PhoStore áp dụng nguyên tắc <strong>thu thập dữ liệu tối thiểu</strong>, chỉ thu thập
            những trường thông tin cần thiết nhất để phục vụ giao dịch:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Dữ liệu tài khoản:</strong> Địa chỉ Email, Tên hiển thị (nếu đăng nhập
              bằng Google hoặc Email), mã tài khoản người dùng trên hệ thống.
            </li>
            <li>
              <strong>Dữ liệu liên kết tùy chọn:</strong> Telegram User ID và Username (chỉ khi khách
              hàng chủ động bấm liên kết tài khoản).
            </li>
            <li>
              <strong>Dữ liệu giao dịch đơn hàng:</strong> Mã đơn hàng, Tên sản phẩm, Số tiền thanh
              toán, Trạng thái bàn giao và Nhật ký đối soát thanh toán / Số dư ví nội bộ.
            </li>
            <li>
              <strong>Cookie & Dữ liệu phiên kỹ thuật:</strong> Cookie phiên đăng nhập được mã hóa
              (<code className="text-xs bg-slate-100 px-1 py-0.5">HttpOnly</code>) và mã bảo vệ
              chống giả mạo yêu cầu (CSRF) nhằm duy trì trạng thái đăng nhập, giỏ hàng và bảo vệ
              an toàn tài khoản; hệ thống không sử dụng cookie theo dõi quảng cáo của bên thứ ba.
            </li>
            <li>
              <strong>Cam kết không thu thập dữ liệu tài chính nhạy cảm:</strong> PhoStore{' '}
              <strong>tuyệt đối không</strong> lưu trữ số thẻ ngân hàng, mã OTP, mật khẩu Internet
              Banking hoặc thông tin tài khoản ngân hàng của khách hàng. Toàn bộ khâu thanh toán được
              thực hiện qua chuyển khoản quét mã VietQR xử lý bởi cổng payOS và ứng dụng của ngân hàng.
            </li>
          </ul>
        </section>

        {/* Section 4 */}
        <section id="thoi-gian-luu-tru" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Thời gian & Phương thức lưu trữ
          </h2>
          <p>
            Dữ liệu cá nhân của khách hàng được lưu trữ bảo mật trên cơ sở dữ liệu có mã hóa cấp máy
            chủ trong suốt thời gian tài khoản khách hàng hoạt động.
          </p>
          <p>
            Dữ liệu lịch sử giao dịch được lưu trữ theo quy định của pháp luật kế toán và thương mại
            điện tử phục vụ đối soát, tra cứu bảo hành và giải quyết khiếu nại (tối thiểu 03 năm kể
            từ ngày giao dịch phát sinh).
          </p>
        </section>

        {/* Section 5 */}
        <section id="chia-se-thong-tin" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Các bên có thể tiếp cận dữ liệu
          </h2>
          <p>
            PhoStore cam kết <strong>không bán, không trao đổi hoặc chia sẻ</strong> dữ liệu cá nhân
            của khách hàng cho bất kỳ bên thứ ba nào vì mục đích quảng cáo thương mại. Dữ liệu chỉ
            được chia sẻ trong phạm vi cần thiết cho các đối tác hạ tầng sau:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Cổng thanh toán payOS:</strong> Nhận diện mã đơn hàng và số tiền giao dịch để
              sinh mã VietQR và gửi tín hiệu xác nhận thanh toán tự động.
            </li>
            <li>
              <strong>Hệ thống quản lý đăng nhập & bảo mật tài khoản (Supabase Auth / Google OAuth):</strong>{' '}
              Xác thực danh tính đăng nhập và mã hóa mật khẩu theo tiêu chuẩn bảo mật.
            </li>
            <li>
              <strong>Cơ quan nhà nước có thẩm quyền:</strong> Khi có yêu cầu bằng văn bản chính thức
              phù hợp với quy định của pháp luật Việt Nam.
            </li>
          </ul>
        </section>

        {/* Section 6 */}
        <section id="quyen-chu-the-du-lieu" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            6. Quyền của chủ thể dữ liệu theo Nghị định 13
          </h2>
          <p>Khách hàng có đầy đủ các quyền của chủ thể dữ liệu theo luật định, bao gồm:</p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Quyền được biết:</strong> Được biết rõ về mục đích, phạm vi và các biện pháp xử
              lý dữ liệu cá nhân của mình.
            </li>
            <li>
              <strong>Quyền truy cập & Chỉnh sửa:</strong> Được tra cứu, tải về hoặc cập nhật thông
              tin tài khoản tại trang <Link href="/account" className="text-brand-700 font-medium hover:underline">Khu vực tài khoản</Link>.
            </li>
            <li>
              <strong>Quyền yêu cầu chỉnh sửa hoặc xóa dữ liệu:</strong> Khách hàng có thể tự cập
              nhật thông tin tại{' '}
              <Link href="/account" className="text-brand-700 font-medium hover:underline">
                Khu vực tài khoản
              </Link>{' '}
              hoặc gửi yêu cầu chỉnh sửa/xóa tài khoản và dữ liệu cá nhân qua Email chính thức hoặc
              kênh hỗ trợ ở Mục 8 (kèm email đăng ký). PhoStore tiếp nhận và phản hồi xử lý trong
              vòng tối đa <strong>72 giờ</strong> (trừ các chứng từ giao dịch bắt buộc lưu trữ tối
              thiểu 03 năm theo quy định kế toán và thương mại điện tử).
            </li>
            <li>
              <strong>Quyền rút lại sự đồng ý:</strong> Khách hàng có thể hủy liên kết Telegram hoặc
              đăng xuất bất kỳ lúc nào tại mục Cài đặt bảo mật.
            </li>
          </ul>
        </section>

        {/* Section 7 */}
        <section id="an-toan-thong-tin" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            7. Biện pháp an toàn & Bảo vệ dữ liệu
          </h2>
          <p>
            Hệ thống PhoStore áp dụng các tiêu chuẩn an toàn kỹ thuật hàng đầu:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>Mã hóa toàn bộ dữ liệu truyền tải trên mạng qua chuẩn kết nối bảo mật HTTPS.</li>
            <li>Mã hóa phiên đăng nhập và bảo vệ tài khoản trước các yêu cầu giả mạo trái phép.</li>
            <li>Phân quyền truy cập nội bộ chặt chẽ theo đúng trách nhiệm xử lý đơn hàng.</li>
          </ul>
        </section>

        {/* Section 8 */}
        <section id="thong-tin-lien-he" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            8. Đơn vị quản lý dữ liệu & Kênh tiếp nhận yêu cầu
          </h2>
          <p>
            Mọi thắc mắc, yêu cầu truy cập, chỉnh sửa, xóa dữ liệu hoặc khiếu nại liên quan đến dữ
            liệu cá nhân, Quý khách vui lòng liên hệ đơn vị/cá nhân quản lý dữ liệu theo thông tin
            chính thức dưới đây. Chúng tôi cam kết phản hồi và xử lý theo đúng quy trình, thời hạn
            tại Nghị định 13/2023/NĐ-CP và Nghị định 52/2013/NĐ-CP:
          </p>
          <LegalEntityCard
            title="Thông tin đơn vị quản lý dữ liệu cá nhân"
            description="Đầu mối tiếp nhận yêu cầu tra cứu, chỉnh sửa, rút lại sự đồng ý và xóa dữ liệu cá nhân:"
          />
        </section>
      </div>
    </PolicyLayout>
  );
}
