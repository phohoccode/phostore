import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Mail,
  Phone,
  MapPin,
  Building2,
  UserCheck,
  FileBadge2,
} from 'lucide-react';
import { DECREE_248_POLICIES, getSiteLegalConfig } from '@/config/site-legal';
import { BctNoticeBadge } from '@/components/storefront/bct-notice-badge';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';
import Image from 'next/image';

export function StorefrontFooter() {
  const legalConfig = getSiteLegalConfig();
  const { businessInfo } = legalConfig;

  const hasSpecificBusinessDetails = Boolean(
    businessInfo.ownerName ||
    businessInfo.representativeName ||
    businessInfo.taxId ||
    businessInfo.businessRegistration ||
    businessInfo.contactAddress ||
    businessInfo.contactEmail ||
    businessInfo.contactPhone,
  );

  return (
    <footer className="border-t border-slate-200/80 bg-white pt-12 pb-8 text-slate-600">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Main 4-Column Grid (3 + 4 + 2 + 3 = 12) */}
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-12 pb-10 border-b border-slate-100">
          {/* Nhóm 1: PhoStore - Thương hiệu, Mô tả & Kênh hỗ trợ */}
          <div className="lg:col-span-3 space-y-3.5">
            <div className="flex items-center gap-2.5">
              <Image
                src="/icons/icon-192x192.png"
                alt="PhoStore Logo"
                width={36}
                height={36}
                loading="lazy"
                decoding="async"
                className="h-9 w-9 rounded-none object-contain"
              />
              <div>
                <span className="text-base font-bold tracking-tight text-slate-900 block leading-tight">
                  {legalConfig.brandName}
                </span>
                <span className="text-[11px] text-slate-400 font-medium block">
                  {legalConfig.tagline}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed max-w-sm">
              {legalConfig.shortDescription}
            </p>

            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Công khai minh bạch theo NĐ 248/2026/NĐ-CP</span>
              </div>

              <div>
                <SupportContactLinks
                  telegramUrl={legalConfig.telegramSupportUrl}
                  facebookUrl={legalConfig.facebookUrl}
                  zaloUrl={legalConfig.zaloUrl}
                />
              </div>

              {/* Biểu tượng Bộ Công Thương - Chỉ hiển thị khi có xác thực chính thức online.gov.vn */}
              <div className="pt-1">
                <BctNoticeBadge />
              </div>
            </div>
          </div>

          {/* Nhóm 2: Chính sách công khai bắt buộc theo đúng trình tự Chương II (Điều 4–16) NĐ 248/2026/NĐ-CP */}
          <div
            aria-label="Chính sách công khai theo Nghị định 248/2026/NĐ-CP"
            className="lg:col-span-4 space-y-3 rounded-none border border-slate-200/80 bg-slate-50/50 p-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Chính sách &amp; Quy định công khai
              </h4>
              <Link
                href="/policies"
                className="text-[11px] font-semibold text-brand-700 hover:underline shrink-0"
              >
                Xem tất cả
              </Link>
            </div>
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
              {DECREE_248_POLICIES.map((policy, idx) => (
                <li key={policy.href} className="leading-snug">
                  <Link
                    href={policy.href}
                    className="hover:text-brand-700 hover:underline underline-offset-4 transition inline-flex items-baseline gap-1 py-0.5"
                  >
                    <span className="text-[10px] font-mono font-semibold text-slate-400 shrink-0">
                      {idx + 1}.
                    </span>
                    <span>{policy.label}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>

          {/* Nhóm 3: Hỗ trợ khách hàng */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Hỗ trợ khách hàng
            </h4>
            <ul className="space-y-2.5 text-xs">
              <li>
                <Link
                  href="/guide/purchase"
                  className="hover:text-brand-700 hover:underline underline-offset-4 transition inline-block py-0.5"
                >
                  Hướng dẫn mua hàng &amp; nhận file
                </Link>
              </li>
              <li>
                <Link
                  href="/policies/warranty"
                  className="hover:text-brand-700 hover:underline underline-offset-4 transition inline-block py-0.5"
                >
                  Chính sách bảo hành
                </Link>
              </li>
              <li>
                <Link
                  href="/account/orders"
                  className="hover:text-brand-700 hover:underline underline-offset-4 transition inline-block py-0.5"
                >
                  Tra cứu đơn hàng &amp; tải ZIP
                </Link>
              </li>
              <li>
                <Link
                  href="/products"
                  className="hover:text-brand-700 hover:underline underline-offset-4 transition inline-block py-0.5"
                >
                  Khám phá danh mục sản phẩm
                </Link>
              </li>
              <li>
                <Link
                  href="/account/connections"
                  className="hover:text-brand-700 hover:underline underline-offset-4 transition inline-block py-0.5"
                >
                  Đồng bộ đơn qua Telegram Bot
                </Link>
              </li>
            </ul>
          </div>

          {/* Nhóm 4: Thông tin chủ quản nền tảng & liên hệ (Điều 4 NĐ 248/2026/NĐ-CP) */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Thông tin chủ quản &amp; liên hệ
            </h4>

            {hasSpecificBusinessDetails ? (
              <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
                {businessInfo.ownerName && (
                  <div className="flex items-start gap-2">
                    <Building2 className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <span className="text-slate-500 block text-[11px]">Chủ quản nền tảng:</span>
                      <span className="font-semibold text-slate-800">{businessInfo.ownerName}</span>
                    </div>
                  </div>
                )}
                {businessInfo.representativeName && (
                  <div className="flex items-start gap-2">
                    <UserCheck className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <span className="text-slate-500 block text-[11px]">Người đại diện / Chủ hộ:</span>
                      <span className="font-medium text-slate-700">
                        {businessInfo.representativeName}
                      </span>
                    </div>
                  </div>
                )}
                {businessInfo.taxId && (
                  <div className="flex items-start gap-2">
                    <span className="text-slate-400 text-xs font-mono font-bold mt-0.5 shrink-0">
                      MST:
                    </span>
                    <div>
                      <span className="font-medium text-slate-700">{businessInfo.taxId}</span>
                    </div>
                  </div>
                )}
                {businessInfo.businessRegistration && (
                  <div className="flex items-start gap-2">
                    <FileBadge2 className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <span className="text-slate-600">{businessInfo.businessRegistration}</span>
                  </div>
                )}
                {businessInfo.contactAddress && (
                  <div className="flex items-start gap-2">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <span className="text-slate-600">{businessInfo.contactAddress}</span>
                  </div>
                )}
                {businessInfo.contactEmail && (
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <a
                      href={`mailto:${businessInfo.contactEmail}`}
                      className="hover:text-brand-700 hover:underline break-all"
                    >
                      {businessInfo.contactEmail}
                    </a>
                  </div>
                )}
                {businessInfo.contactPhone && (
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <a
                      href={`tel:${businessInfo.contactPhone}`}
                      className="hover:text-brand-700 hover:underline"
                    >
                      {businessInfo.contactPhone}
                    </a>
                  </div>
                )}
                <div className="pt-1 text-[11px] text-slate-400">{businessInfo.operatingHours}</div>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-500 leading-relaxed">
                <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-none p-2.5">
                  Website đang hoàn thiện hồ sơ thông báo nền tảng thương mại điện tử kinh doanh
                  trực tiếp theo Nghị định số 248/2026/NĐ-CP với cơ quan quản lý nhà nước có thẩm
                  quyền.
                </p>
                <div className="text-[11px] space-y-1">
                  <div className="text-slate-700 font-medium">Hỗ trợ &amp; Tiếp nhận thông tin:</div>
                  <div className="text-slate-600">
                    Kênh hỗ trợ chính: Telegram{' '}
                    <a
                      href={legalConfig.telegramSupportUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-brand-700 font-semibold hover:underline"
                    >
                      {legalConfig.telegramSupportUsername}
                    </a>
                  </div>
                  <div className="text-slate-400 pt-0.5">{businessInfo.operatingHours}</div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom copyright & quick nav */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p className="text-center sm:text-left">
            © {new Date().getFullYear()} {legalConfig.brandName}. Bản quyền nội dung &amp; phần mềm
            thuộc {legalConfig.brandName}.
          </p>
          <div className="flex flex-wrap justify-center sm:justify-end items-center gap-3 sm:gap-4 text-xs">
            <Link href="/" className="hover:text-slate-700 transition">
              Trang chủ
            </Link>
            <span>•</span>
            <Link href="/products" className="hover:text-slate-700 transition">
              Sản phẩm
            </Link>
            <span>•</span>
            <Link href="/account/orders" className="hover:text-slate-700 transition">
              Đơn hàng
            </Link>
            <span>•</span>
            <Link href="/policies" className="hover:text-slate-700 transition font-medium text-slate-600">
              Trung tâm chính sách
            </Link>
            <span>•</span>
            <Link href="/policies/owner" className="hover:text-slate-700 transition">
              Chủ quản
            </Link>
            <span>•</span>
            <Link href="/policies/privacy" className="hover:text-slate-700 transition">
              Bảo mật
            </Link>
            <span>•</span>
            <Link href="/support/complaints" className="hover:text-slate-700 transition">
              Khiếu nại
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
