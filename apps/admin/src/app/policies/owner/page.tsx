import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyLayout } from '@/components/policy/policy-layout';
import { LegalEntityCard } from '@/components/policy/legal-entity-card';
import { getSiteLegalConfig } from '@/config/site-legal';

export const metadata: Metadata = {
  title: 'Thông tin về chủ quản nền tảng thương mại điện tử | PhoStore',
  description:
    'Thông tin pháp lý công khai về chủ quản nền tảng thương mại điện tử kinh doanh trực tiếp PhoStore theo Điều 4 Nghị định số 248/2026/NĐ-CP.',
};

const TOC = [
  { id: 'thong-tin-dinh-danh', title: '1. Thông tin định danh chủ quản nền tảng' },
  { id: 'loai-hinh-nen-tang', title: '2. Loại hình hoạt động và phạm vi kinh doanh' },
  { id: 'kenh-lien-he-chinh-thuc', title: '3. Đầu mối liên hệ và tiếp nhận thông tin' },
];

export default function OwnerInfoPolicyPage() {
  const legal = getSiteLegalConfig();

  return (
    <PolicyLayout
      badge="Điều 4 • Nghị định 248/2026/NĐ-CP"
      title="Thông tin về chủ quản nền tảng thương mại điện tử"
      description="Công bố đầy đủ, chính xác thông tin pháp lý về chủ quản nền tảng, địa chỉ trụ sở/cư trú, mã số thuế và kênh liên hệ chính thức của nền tảng thương mại điện tử PhoStore."
      lastUpdated="08/12/2026"
      tableOfContents={TOC}
    >
      <div className="space-y-8 text-sm text-slate-700 leading-relaxed">
        <p>
          Thông tin dưới đây được công bố công khai theo quy định tại{' '}
          <strong>Điều 4 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026</strong> của Chính phủ quy
          định chi tiết một số điều của <strong>Luật Thương mại điện tử số 122/2025/QH15</strong>.
        </p>

        {/* 1. Thông tin định danh chủ quản */}
        <section id="thong-tin-dinh-danh" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Thông tin định danh chủ quản nền tảng
          </h2>
          <p>
            Chủ quản trực tiếp thiết lập, sở hữu và vận hành nền tảng thương mại điện tử{' '}
            <strong>{legal.brandName}</strong> (tên miền <strong>{legal.platformDomain}</strong>)
            công khai các thông tin pháp lý sau:
          </p>
          <LegalEntityCard
            title="Hồ sơ pháp lý chủ quản nền tảng (Điều 4 NĐ 248/2026/NĐ-CP)"
            description="Thông tin đăng ký kinh doanh, mã số thuế, địa chỉ liên hệ và đầu mối trực tiếp chịu trách nhiệm vận hành nền tảng:"
          />
        </section>

        {/* 2. Loại hình hoạt động */}
        <section id="loai-hinh-nen-tang" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            2. Loại hình hoạt động và phạm vi kinh doanh
          </h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-600">
            <li>
              <strong>Loại hình nền tảng:</strong> Nền tảng thương mại điện tử kinh doanh trực tiếp
              có chức năng đặt hàng trực tuyến (Hộ kinh doanh trực tiếp bán sản phẩm số và cung cấp
              dịch vụ công nghệ số tới người mua; không tổ chức sàn trung gian cho bên thứ ba mở
              gian hàng và không tổ chức hoạt động livestream bán hàng).
            </li>
            <li>
              <strong>Nhóm sản phẩm và dịch vụ cung cấp:</strong> Tài nguyên lập trình, gói tệp tin
              số (<code>.ZIP</code>), mã kích hoạt bản quyền phần mềm và dịch vụ nâng cấp/cấp quyền
              sử dụng tài khoản phần mềm chính hãng.
            </li>
            <li>
              <strong>Tuân thủ pháp luật ngành nghề:</strong> Toàn bộ sản phẩm số và dịch vụ kinh
              doanh trên nền tảng không thuộc danh mục hàng hóa, dịch vụ cấm kinh doanh theo quy
              định pháp luật Việt Nam.
            </li>
          </ul>
        </section>

        {/* 3. Kênh liên hệ */}
        <section id="kenh-lien-he-chinh-thuc" className="space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">
            3. Đầu mối liên hệ và tiếp nhận thông tin
          </h2>
          <p>
            Mọi yêu cầu tra cứu thông tin, hỗ trợ kỹ thuật, bảo hành, yêu cầu liên quan đến dữ liệu
            cá nhân hoặc phản ánh, khiếu nại từ người mua và cơ quan quản lý nhà nước được tiếp nhận
            trực tiếp qua các thông tin chính thức tại Mục 1 hoặc theo quy trình công khai tại{' '}
            <Link href="/support/complaints" className="text-brand-700 font-semibold hover:underline">
              Phương thức tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại (Điều 7)
            </Link>
            .
          </p>
        </section>
      </div>
    </PolicyLayout>
  );
}
