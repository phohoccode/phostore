import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách bảo mật | PhoStore',
  description:
    'Chính sách bảo mật thông tin và dữ liệu cá nhân theo Điều 5 Nghị định số 248/2026/NĐ-CP và quy định pháp luật về bảo vệ dữ liệu cá nhân.',
};

const TOC = [
  { id: 'muc-dich-pham-vi-thu-thap', title: '1. Mục đích và phạm vi thu thập thông tin' },
  { id: 'pham-vi-su-dung', title: '2. Phạm vi sử dụng thông tin' },
  { id: 'thoi-gian-luu-tru', title: '3. Thời gian lưu trữ thông tin' },
  { id: 'doi-tuong-tiep-can', title: '4. Tổ chức, cá nhân có thể được tiếp cận thông tin cá nhân' },
  { id: 'bien-phap-bao-mat', title: '5. Biện pháp bảo mật thông tin, dữ liệu của người sử dụng' },
  { id: 'quyen-kiem-tra-chinh-sua', title: '6. Quyền kiểm tra, cập nhật, điều chỉnh, hủy bỏ dữ liệu và khiếu nại' },
];

export default function PrivacyPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 5 • Nghị định 248/2026/NĐ-CP"
      title="Chính sách bảo mật"
      description="Quy định công khai về mục đích và phạm vi thu thập, phạm vi sử dụng, thời gian lưu trữ, đối tượng tiếp cận và biện pháp bảo mật dữ liệu cá nhân trên nền tảng thương mại điện tử PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Chính sách bảo mật này được xây dựng và công bố công khai theo quy định tại{' '}
          <strong>Điều 5 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> quy định chi tiết một
          số điều của <strong>Luật Thương mại điện tử số 122/2025/QH15</strong> và pháp luật hiện
          hành về bảo vệ dữ liệu cá nhân.
        </p>

        {/* 1. Điểm a khoản 1 Điều 5 */}
        <section id="muc-dich-pham-vi-thu-thap" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Mục đích và phạm vi thu thập thông tin
          </h2>
          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900">1.1. Mục đích thu thập thông tin:</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                Xác thực tài khoản người mua, tiếp nhận và xử lý đơn đặt hàng trực tuyến trên nền
                tảng PhoStore.
              </li>
              <li>
                Khởi tạo giao dịch thanh toán (chuyển khoản VietQR qua cổng payOS hoặc khấu trừ Số
                dư ví trả trước nội bộ) và thực hiện bàn giao sản phẩm số, gói tệp tin (<code>.ZIP</code>)
                hoặc kích hoạt dịch vụ số.
              </li>
              <li>
                Quản lý lịch sử đơn hàng, hỗ trợ kỹ thuật, tiếp nhận và giải quyết phản ánh, yêu
                cầu, khiếu nại, bảo hành và hoàn tiền.
              </li>
              <li>
                Đồng bộ thông báo trạng thái đơn hàng qua Telegram Bot khi người mua chủ động thực
                hiện liên kết tài khoản.
              </li>
              <li>
                Thực hiện nghĩa vụ lưu trữ chứng từ, đối soát kế toán và cung cấp thông tin khi có
                yêu cầu hợp pháp của cơ quan nhà nước có thẩm quyền.
              </li>
            </ul>
          </div>

          <div className="space-y-2 pt-1">
            <h3 className="font-semibold text-slate-900">1.2. Phạm vi thông tin thu thập:</h3>
            <p>
              PhoStore áp dụng nguyên tắc thu thập tối thiểu, chỉ thu thập các nhóm dữ liệu cần
              thiết cho giao dịch:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                <strong>Thông tin định danh tài khoản:</strong> Địa chỉ email, tên hiển thị, mã định
                danh tài khoản người mua trên hệ thống (khi đăng ký bằng Email/Mật khẩu hoặc đăng
                nhập Google OAuth).
              </li>
              <li>
                <strong>Thông tin phục vụ cung ứng dịch vụ (nếu gói sản phẩm yêu cầu):</strong> Email
                hoặc tên tài khoản đích để thực hiện nâng cấp gói dịch vụ chính chủ. Hệ thống{' '}
                <strong>không bao giờ yêu cầu</strong> mật khẩu email cá nhân hay mã OTP của người
                mua.
              </li>
              <li>
                <strong>Thông tin liên kết tùy chọn:</strong> Telegram User ID và Username (chỉ thu
                thập khi người mua chủ động xác nhận liên kết với Telegram Bot).
              </li>
              <li>
                <strong>Thông tin giao dịch:</strong> Mã đơn hàng, sản phẩm/dịch vụ đặt mua, số tiền
                thanh toán, trạng thái giao dịch, nhật ký bàn giao và lịch sử Số dư ví trả trước nội
                bộ.
              </li>
              <li>
                <strong>Dữ liệu kỹ thuật phiên làm việc:</strong> Cookie phiên đăng nhập được mã hóa
                (<code>HttpOnly</code>) và mã bảo vệ chống giả mạo yêu cầu (CSRF) để duy trì trạng
                thái đăng nhập và giỏ hàng. Nền tảng không sử dụng cookie theo dõi quảng cáo của bên
                thứ ba.
              </li>
              <li>
                <strong>Không thu thập thông tin tài chính nhạy cảm:</strong> PhoStore tuyệt đối
                không thu thập, lưu trữ số thẻ ngân hàng, mật khẩu ngân hàng hay mã OTP của người
                mua.
              </li>
            </ul>
          </div>
        </section>

        {/* 2. Điểm b khoản 1 Điều 5 */}
        <section id="pham-vi-su-dung" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Phạm vi sử dụng thông tin
          </h2>
          <p>
            Thông tin cá nhân thu thập được chỉ được sử dụng trong phạm vi nội bộ hoạt động vận hành
            nền tảng PhoStore cho các hoạt động sau:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              Xác nhận đơn hàng, đối soát thanh toán, cấp phát quyền tải tệp tin và bàn giao sản
              phẩm/dịch vụ số cho đúng người mua.
            </li>
            <li>
              Gửi thông báo kỹ thuật liên quan trực tiếp đến đơn hàng, cập nhật trạng thái xử lý yêu
              cầu bảo hành, đổi trả, chấm dứt dịch vụ hoặc hoàn tiền.
            </li>
            <li>
              Phát hiện, ngăn chặn hành vi gian lận giao dịch, truy cập trái phép hoặc lạm dụng hệ
              thống.
            </li>
            <li>
              PhoStore cam kết <strong>không mua bán, không trao đổi, không chia sẻ</strong> thông
              tin cá nhân của người sử dụng cho bất kỳ bên thứ ba nào vì mục đích quảng cáo hoặc tiếp
              thị thương mại.
            </li>
          </ul>
        </section>

        {/* 3. Điểm c khoản 1 Điều 5 */}
        <section id="thoi-gian-luu-tru" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Thời gian lưu trữ thông tin
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Dữ liệu tài khoản người mua:</strong> Được lưu trữ trong suốt thời gian tài
              khoản hoạt động trên hệ thống cho đến khi người mua có yêu cầu hủy bỏ, xóa tài khoản
              hoặc tự thực hiện hủy liên kết.
            </li>
            <li>
              <strong>Dữ liệu giao dịch, đơn hàng và chứng từ đối soát:</strong> Được lưu trữ tối
              thiểu <strong>03 năm</strong> kể từ thời điểm phát sinh giao dịch nhằm phục vụ tra cứu
              bảo hành, giải quyết khiếu nại và tuân thủ quy định pháp luật về kế toán, thuế và
              thương mại điện tử.
            </li>
            <li>
              Sau khi hết thời hạn lưu trữ bắt buộc theo pháp luật hoặc khi nhận được yêu cầu xóa hợp
              lệ không thuộc phạm vi lưu trữ bắt buộc, dữ liệu sẽ được xóa vĩnh viễn hoặc ẩn danh hóa
              an toàn trên cơ sở dữ liệu.
            </li>
          </ul>
        </section>

        {/* 4. Điểm d khoản 1 Điều 5 */}
        <section id="doi-tuong-tiep-can" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Tổ chức, cá nhân có thể được tiếp cận thông tin cá nhân
          </h2>
          <p>
            Ngoài chủ quản nền tảng PhoStore và bộ phận kỹ thuật được phân quyền trực tiếp để vận
            hành đơn hàng, thông tin cần thiết chỉ được tiếp cận bởi các chủ thể sau trong phạm vi
            tối thiểu:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Đơn vị trung gian thanh toán payOS:</strong> Tiếp nhận mã đơn hàng và số tiền
              giao dịch để tạo mã VietQR và trả tín hiệu xác nhận thanh toán tự động.
            </li>
            <li>
              <strong>Nhà cung cấp hạ tầng xác thực và lưu trữ (Supabase Auth / Google OAuth):</strong>{' '}
              Phục vụ xác thực đăng nhập an toàn và mã hóa dữ liệu người dùng.
            </li>
            <li>
              <strong>Cơ quan nhà nước có thẩm quyền:</strong> Khi có yêu cầu hợp pháp bằng văn bản
              phục vụ công tác kiểm tra, thanh tra, điều tra hoặc giải quyết tranh chấp theo quy định
              pháp luật Việt Nam.
            </li>
          </ul>
        </section>

        {/* 5. Điểm đ khoản 1 Điều 5 */}
        <section id="bien-phap-bao-mat" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            5. Biện pháp bảo mật thông tin, dữ liệu của người sử dụng
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              Toàn bộ dữ liệu truyền tải giữa thiết bị người dùng và máy chủ PhoStore được mã hóa qua
              giao thức <strong>HTTPS/TLS</strong>.
            </li>
            <li>
              Phiên đăng nhập được mã hóa bằng thuật toán <strong>AES-256-GCM</strong>, lưu dưới
              dạng cookie <code>HttpOnly</code> kèm cơ chế kiểm tra mã CSRF để ngăn chặn tấn công
              chiếm đoạt phiên.
            </li>
            <li>
              Dữ liệu bàn giao sản phẩm số và tệp tin tải về được kiểm soát quyền truy cập chặt chẽ
              theo đúng chủ sở hữu đơn hàng; cơ sở dữ liệu được phân quyền tối thiểu và sao lưu định
              kỳ.
            </li>
            <li>
              Trường hợp phát sinh sự cố an toàn thông tin ảnh hưởng đến dữ liệu cá nhân, PhoStore có
              trách nhiệm áp dụng ngay biện pháp khắc phục, thông báo tới người sử dụng bị ảnh hưởng
              và phối hợp với cơ quan chức năng theo quy định pháp luật.
            </li>
          </ul>
        </section>

        {/* 6. Quyền của người sử dụng & đầu mối tiếp nhận */}
        <section id="quyen-kiem-tra-chinh-sua" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            6. Quyền kiểm tra, cập nhật, điều chỉnh, hủy bỏ dữ liệu và khiếu nại
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
            <li>
              <strong>Tự kiểm tra và cập nhật:</strong> Người sử dụng có thể đăng nhập tại{' '}
              <Link href="/account" className="text-brand-700 font-semibold hover:underline">
                Khu vực tài khoản
              </Link>{' '}
              để xem lịch sử giao dịch, cập nhật thông tin tài khoản, đổi mật khẩu hoặc hủy liên kết
              Telegram bất kỳ lúc nào.
            </li>
            <li>
              <strong>Yêu cầu chỉnh sửa, xóa dữ liệu hoặc rút lại sự đồng ý:</strong> Người sử dụng
              gửi yêu cầu qua Email, Số điện thoại hoặc kênh hỗ trợ chính thức nêu dưới đây (kèm
              email đăng ký tài khoản). PhoStore tiếp nhận và phản hồi xử lý trong thời hạn tối đa{' '}
              <strong>72 giờ</strong> (trừ chứng từ giao dịch thuộc diện lưu trữ bắt buộc theo quy
              định pháp luật).
            </li>
            <li>
              <strong>Cơ chế tiếp nhận khiếu nại về dữ liệu cá nhân:</strong> Mọi khiếu nại liên
              quan đến việc thông tin cá nhân bị sử dụng sai mục đích hoặc vượt phạm vi đã công bố
              được tiếp nhận và giải quyết theo{' '}
              <Link href="/support/complaints" className="text-brand-700 font-semibold hover:underline">
                Phương thức tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại
              </Link>
              .
            </li>
          </ul>
          <LegalEntityCard
            title="Đơn vị thu thập, quản lý thông tin & đầu mối tiếp nhận yêu cầu"
            description="Người sử dụng có thể liên hệ trực tiếp chủ quản nền tảng PhoStore theo thông tin dưới đây để kiểm tra, điều chỉnh, hủy bỏ dữ liệu cá nhân hoặc gửi khiếu nại:"
          />
        </section>
      </div>
    </PolicyLayout>
  );
}
