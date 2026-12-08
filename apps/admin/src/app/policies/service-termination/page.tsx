import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';

export const metadata: Metadata = {
  title: 'Chính sách chấm dứt dịch vụ và hoàn tiền | PhoStore',
  description:
    'Quy định công khai về các trường hợp chấm dứt dịch vụ và giải quyết hậu quả pháp lý, thời điểm chấm dứt hiệu lực, quy trình phản hồi thông báo chấm dứt và cách thức hoàn tiền theo Điều 16 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'truong-hop-cham-dut', title: '1. Các trường hợp chấm dứt dịch vụ và giải quyết hậu quả pháp lý' },
  { id: 'thoi-diem-cham-dut-thanh-toan', title: '2. Thời điểm hợp đồng chấm dứt hiệu lực và thanh toán phí khi người mua chủ động chấm dứt' },
  { id: 'quy-trinh-thoi-han-phan-hoi', title: '3. Quy trình và thời hạn phản hồi thông báo chấm dứt dịch vụ' },
  { id: 'cach-thuc-hoan-tien', title: '4. Cách thức tính và hoàn tiền khi chấm dứt dịch vụ' },
];

export default function ServiceTerminationPolicyPage() {
  return (
    <PolicyLayout
      badge="Điều 16 • Nghị định 248/2026/NĐ-CP"
      title="Chính sách chấm dứt dịch vụ và hoàn tiền"
      description="Quy định minh bạch các trường hợp chấm dứt dịch vụ, thời điểm chấm dứt hiệu lực hợp đồng, quy trình và thời hạn phản hồi thông báo chấm dứt cùng phương thức hoàn tiền tại PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Chính sách chấm dứt dịch vụ và hoàn tiền này được xây dựng và công bố công khai theo{' '}
          <strong>Điều 16 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> quy định chi tiết một
          số điều của Luật Thương mại điện tử số 122/2025/QH15.
        </p>

        {/* 1. Khoản 1 Điều 16: Các trường hợp chấm dứt dịch vụ và giải quyết hậu quả pháp lý */}
        <section id="truong-hop-cham-dut" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Các trường hợp chấm dứt dịch vụ và giải quyết hậu quả pháp lý
          </h2>
          <p>Giao dịch cung cấp dịch vụ trên nền tảng PhoStore chấm dứt trong các trường hợp sau:</p>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Hết thời hạn sử dụng gói dịch vụ đã mua:</strong> Dịch vụ tự động kết thúc khi
              hết chu kỳ thời hạn ghi trên đơn hàng (không tự động gia hạn trừ tiền thẻ/tài khoản
              của người mua). Các bên không phát sinh nghĩa vụ tài chính mới; dữ liệu lịch sử đơn
              hàng tiếp tục được lưu trữ bảo mật theo Chính sách bảo mật.
            </li>
            <li>
              <strong>Người mua chủ động yêu cầu chấm dứt dịch vụ trước hạn:</strong> Người mua có
              quyền gửi thông báo chấm dứt khi không còn nhu cầu sử dụng dịch vụ hoặc khi dịch vụ
              gặp sự cố kỹ thuật kéo dài không được khắc phục đúng cam kết. Hậu quả pháp lý và nghĩa
              vụ thanh toán/hoàn tiền được giải quyết theo Mục 2 và Mục 4 dưới đây.
            </li>
            <li>
              <strong>PhoStore không thể tiếp tục cung cấp dịch vụ theo cam kết:</strong> Trường hợp
              gói dịch vụ bị gián đoạn vĩnh viễn do nguồn cung hoặc nhà phát triển gốc ngừng cung
              cấp trong thời hạn bảo hành mà PhoStore không thể khắc phục hoặc cấp gói tương đương
              trong vòng 24 giờ, hợp đồng dịch vụ chấm dứt và PhoStore chịu trách nhiệm hoàn trả
              phần giá trị dịch vụ chưa được sử dụng (hoặc 100% giá trị đơn hàng nếu lỗi phát sinh
              ngay khi kích hoạt).
            </li>
            <li>
              <strong>Chấm dứt do vi phạm nghiêm trọng điều khoản sử dụng:</strong> PhoStore có quyền
              đơn phương chấm dứt quyền sử dụng dịch vụ nếu người mua thực hiện hành vi gian lận
              thanh toán, sử dụng dịch vụ vào mục đích vi phạm pháp luật Việt Nam hoặc cố tình chia
              sẻ, phá hoại gây khóa tài khoản trái quy định. Trường hợp này người mua không được
              hoàn lại phí dịch vụ đã thanh toán và tự chịu trách nhiệm đối với thiệt hại phát sinh
              (nếu có) theo quy định pháp luật.
            </li>
            <li>
              <strong>Sự kiện bất khả kháng:</strong> Do thiên tai, chiến tranh, yêu cầu ngừng hoạt
              động bắt buộc của cơ quan nhà nước có thẩm quyền. Hai bên phối hợp đối soát và giải
              quyết quyền lợi công bằng trên cơ sở phần dịch vụ thực tế đã cung cấp.
            </li>
          </ul>
        </section>

        {/* 2. Khoản 2 Điều 16: Thời điểm chấm dứt hiệu lực & thanh toán phí khi người mua chủ động chấm dứt */}
        <section id="thoi-diem-cham-dut-thanh-toan" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Thời điểm hợp đồng chấm dứt hiệu lực và thanh toán phí khi người mua chủ động chấm dứt
          </h2>
          <div className="rounded-none border-l-2 border-blue-500 bg-blue-50/60 p-4 space-y-1.5">
            <span className="font-bold text-blue-950 block">Xác định rõ thời điểm chấm dứt hiệu lực:</span>
            <p className="text-xs text-blue-900 leading-relaxed">
              Khi người mua là bên chủ động yêu cầu chấm dứt dịch vụ,{' '}
              <strong>
                thời điểm hợp đồng dịch vụ chấm dứt hiệu lực được tính ngay từ thời điểm người mua
                gửi thông báo chấm dứt hợp lệ
              </strong>{' '}
              qua hệ thống đơn hàng hoặc các kênh tiếp nhận chính thức của PhoStore (Email, Hotline,
              Telegram).
            </p>
          </div>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Trường hợp đơn hàng chưa thanh toán hoặc đã thanh toán nhưng chưa kích hoạt dịch vụ:</strong>{' '}
              Hợp đồng chấm dứt ngay tại thời điểm gửi thông báo; người mua không phải thanh toán
              bất kỳ khoản phí nào (nếu đã chuyển tiền trước đó thì được hoàn trả 100%).
            </li>
            <li>
              <strong>Trường hợp dịch vụ đã được kích hoạt và đang sử dụng bình thường theo đúng cam kết:</strong>{' '}
              Do đặc thù bản quyền/dịch vụ số trả trước một lần theo chu kỳ không thể thu hồi chi
              phí bản quyền đã kích hoạt từ nhà phát triển gốc, người mua chỉ thanh toán phần chi
              phí gói đã đặt mua ban đầu và không phát sinh bất kỳ khoản phí phạt chấm dứt hợp đồng
              hay phí duy trì định kỳ nào về sau. Trường hợp dịch vụ có lỗi thuộc trách nhiệm của
              PhoStore, phần phí của thời gian chưa sử dụng sẽ được hoàn trả theo Mục 4.
            </li>
            <li>
              <strong>Nghĩa vụ tài chính khi chấm dứt tài khoản:</strong> Nếu người mua đồng thời
              yêu cầu đóng tài khoản PhoStore và vẫn còn số dư khả dụng trong{' '}
              <Link href="/account/wallet" className="text-brand-700 font-semibold hover:underline">
                Ví của tôi
              </Link>{' '}
              từ các giao dịch hợp lệ, PhoStore thực hiện đối soát và hoàn trả phần số dư hợp lệ về
              tài khoản ngân hàng chính chủ của người mua trước khi đóng tài khoản.
            </li>
          </ul>
        </section>

        {/* 3. Khoản 3 Điều 16: Quy trình và thời hạn phản hồi khi người mua gửi thông báo chấm dứt */}
        <section id="quy-trinh-thoi-han-phan-hoi" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Quy trình và thời hạn phản hồi thông báo chấm dứt dịch vụ
          </h2>
          <ol className="list-decimal pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Bước 1 – Gửi thông báo chấm dứt dịch vụ:</strong> Người mua gửi thông báo qua
              một trong các kênh chính thức: trực tiếp tại chi tiết đơn hàng trên{' '}
              <Link href="/account/orders" className="text-brand-700 font-semibold hover:underline">
                Đơn hàng &amp; Bản quyền
              </Link>
              , Email hỗ trợ, Số điện thoại hoặc Telegram{' '}
              <a
                href="https://t.me/phohoccode"
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 font-semibold hover:underline"
              >
                @phohoccode
              </a>{' '}
              kèm Mã đơn hàng (<code>#SS...</code>), email đăng ký và lý do chấm dứt.
            </li>
            <li>
              <strong>Bước 2 – Thời hạn phản hồi tiếp nhận thông báo:</strong> PhoStore xác nhận
              tiếp nhận thông báo chấm dứt dịch vụ của người mua trong vòng{' '}
              <strong>15 – 30 phút</strong> trong khung giờ hỗ trợ trực tiếp (08:00–22:00) và{' '}
              <strong>chậm nhất không quá 24 giờ làm việc</strong> kể từ thời điểm người mua gửi
              thông báo.
            </li>
            <li>
              <strong>Bước 3 – Đối soát trạng thái và xác nhận chấm dứt:</strong> Trong vòng tối đa{' '}
              <strong>24 giờ làm việc</strong> kể từ khi tiếp nhận, PhoStore kiểm tra trạng thái
              kích hoạt, thời gian sử dụng thực tế, gửi văn bản/tin nhắn xác nhận chấm dứt dịch vụ
              và thông báo rõ số tiền được hoàn trả (nếu phát sinh).
            </li>
            <li>
              <strong>Bước 4 – Hoàn tất thanh toán hoàn tiền và đóng hồ sơ:</strong> PhoStore thực
              hiện hoàn tiền theo Mục 4 và gửi chứng từ xác nhận hoàn tất cho người mua.
            </li>
          </ol>
        </section>

        {/* 4. Khoản 4 Điều 16: Cách thức hoàn tiền cụ thể khi chấm dứt dịch vụ */}
        <section id="cach-thuc-hoan-tien" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            4. Cách thức tính và hoàn tiền khi chấm dứt dịch vụ
          </h2>
          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900">4.1. Nguyên tắc tính số tiền hoàn lại:</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                <strong>Hoàn 100% giá trị đơn hàng:</strong> Áp dụng khi dịch vụ chưa được kích hoạt
                tại thời điểm người mua gửi thông báo chấm dứt, hoặc dịch vụ bị lỗi ngay từ thời
                điểm bàn giao mà PhoStore không thể khắc phục/thay thế trong vòng 24 giờ.
              </li>
              <li>
                <strong>Hoàn theo tỷ lệ thời gian chưa sử dụng:</strong> Áp dụng khi dịch vụ đang
                hoạt động trong thời hạn bảo hành bị gián đoạn vĩnh viễn do lỗi hệ thống/nguồn cung
                mà không thể cấp đổi tương đương. Công thức tính minh bạch:{' '}
                <em>
                  Số tiền hoàn = (Giá trị đơn hàng đã thanh toán ÷ Tổng số ngày của gói dịch vụ) ×
                  Số ngày sử dụng còn lại tính từ thời điểm phát sinh sự cố/chấm dứt
                </em>
                .
              </li>
            </ul>
          </div>

          <div className="space-y-2 pt-1">
            <h3 className="font-semibold text-slate-900">
              4.2. Phương thức, thời hạn và chi phí hoàn tiền:
            </h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                <strong>Phương thức hoàn tiền:</strong> Chuyển khoản ngân hàng trực tiếp về tài
                khoản ngân hàng chính chủ của người mua (đối với đơn thanh toán VietQR hoặc theo yêu
                cầu rút tiền của người mua), hoặc hoàn trực tiếp về <strong>Số dư ví nội bộ</strong>{' '}
                trên tài khoản PhoStore (đối với đơn thanh toán bằng Số dư ví nếu người mua đồng ý
                giữ lại để sử dụng cho đơn hàng khác).
              </li>
              <li>
                <strong>Thời hạn hoàn tiền:</strong> Hoàn tất trong vòng{' '}
                <strong>24 đến 48 giờ làm việc</strong> kể từ thời điểm hai bên xác nhận số tiền
                hoàn và người mua cung cấp đầy đủ thông tin tài khoản nhận tiền.
              </li>
              <li>
                <strong>Chi phí hoàn tiền:</strong> Người mua <strong>không phải chịu bất kỳ khoản phí nào (0 ₫)</strong>;
                toàn bộ phí chuyển khoản ngân hàng (nếu có) do PhoStore chi trả.
              </li>
            </ul>
          </div>
          <LegalEntityCard />
        </section>
      </div>
    </PolicyLayout>
  );
}
