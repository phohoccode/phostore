'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Building2,
  Shield,
  Scale,
  AlertCircle,
  Tag,
  Ban,
  CreditCard,
  SlidersHorizontal,
  Truck,
  RotateCcw,
  Laptop,
  PowerOff,
  ShieldCheck,
  HelpCircle,
  BookOpen,
  ChevronRight,
  Mail,
  Phone,
  type LucideIcon,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { MagicDotBackground } from '@/components/storefront/magic-dot-background';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';
import { StatusBadge } from '@/components/Badge';
import { DECREE_248_POLICIES, getSiteLegalConfig } from '@/config/site-legal';

export interface PolicyTocItem {
  id: string;
  title: string;
}

export interface PolicyLayoutProps {
  badge?: string;
  title: string;
  description: string;
  lastUpdated?: string;
  tableOfContents?: PolicyTocItem[];
  children: React.ReactNode;
}

const SIDEBAR_ICONS: Record<string, LucideIcon> = {
  '/policies/owner': Building2,
  '/policies/privacy': Shield,
  '/policies/terms': Scale,
  '/support/complaints': AlertCircle,
  '/policies/pricing': Tag,
  '/policies/conditions': Ban,
  '/policies/payment': CreditCard,
  '/policies/display-priority': SlidersHorizontal,
  '/policies/delivery': Truck,
  '/policies/refund': RotateCcw,
  '/policies/service-delivery': Laptop,
  '/policies/service-termination': PowerOff,
};

const SUPPLEMENTAL_NAV_LINKS = [
  {
    href: '/policies/warranty',
    label: 'Chính sách bảo hành',
    icon: ShieldCheck,
  },
  {
    href: '/guide/purchase',
    label: 'Hướng dẫn mua hàng',
    icon: BookOpen,
  },
];

function formatTocLabel(index: number, title: string): string {
  return `${index + 1}. ${title.replace(/^\d+\.\s*/, '')}`;
}

export function PolicyLayout({
  badge = 'Chính sách & Quy định',
  title,
  description,
  lastUpdated = '08/12/2026',
  tableOfContents,
  children,
}: PolicyLayoutProps) {
  const pathname = usePathname();
  const legal = getSiteLegalConfig();

  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans bg-surface-bg">
      <CustomerHeader />

      <main className="flex-1">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
          {/* Breadcrumb Navigation */}
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500 py-1"
          >
            <Link
              href="/"
              className="inline-flex min-h-[36px] sm:min-h-0 items-center hover:text-slate-800 transition shrink-0"
            >
              Trang chủ
            </Link>
            <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
            <Link
              href="/policies"
              className="inline-flex min-h-[36px] sm:min-h-0 items-center hover:text-slate-800 transition shrink-0"
            >
              Chính sách
            </Link>
            <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
            <span className="text-brand-700 font-semibold min-w-0 break-words">{title}</span>
          </nav>

          {/* Header Banner */}
          <header className="relative overflow-hidden border border-slate-200/80 bg-white px-5 py-6 sm:px-7 sm:py-7">
            <MagicDotBackground preset="compact" surface="light" />
            <div className="relative z-[1] space-y-3">
              <StatusBadge tone="brand">{badge}</StatusBadge>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-900">
                {title}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-3xl">
                {description}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 pt-1">
                <span>Cập nhật lần cuối: {lastUpdated}</span>
                <span className="hidden sm:inline" aria-hidden="true">
                  •
                </span>
                <span>Nền tảng thương mại điện tử kinh doanh trực tiếp {legal.brandName}</span>
              </div>
            </div>
          </header>

          {/* Compliance Disclaimer Notice */}
          <div className="rounded-none border border-slate-200 bg-white p-4 text-xs text-slate-600 leading-relaxed space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              <ShieldCheck className="h-4 w-4 text-brand-600 shrink-0" />
              <span>Công bố thông tin theo Luật Thương mại điện tử &amp; Nghị định 248/2026/NĐ-CP</span>
            </div>
            <p className="text-slate-500">
              Văn bản này được xây dựng và công khai theo đúng bố cục, trình tự Chương II (Điều 4
              đến Điều 16) Nghị định số 248/2026/NĐ-CP ngày 30/6/2026 quy định chi tiết một số điều
              của Luật Thương mại điện tử số 122/2025/QH15, phản ánh chính xác thực tế vận hành của
              nền tảng thương mại điện tử kinh doanh trực tiếp {legal.brandName}.
            </p>
          </div>

          {/* 2-Column Content Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Main Content Area */}
            <article className="lg:col-span-8 space-y-6">
              {/* Mobile Table of Contents */}
              {tableOfContents && tableOfContents.length > 0 && (
                <div className="lg:hidden rounded-none border border-slate-200/90 bg-white p-4 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-brand-600" />
                    <span>Mục lục nội dung</span>
                  </div>
                  <nav aria-label="Mục lục trên thiết bị di động">
                    <ol className="list-none space-y-1 text-xs text-slate-600">
                      {tableOfContents.map((item, idx) => (
                        <li key={item.id}>
                          <a
                            href={`#${item.id}`}
                            className="hover:text-brand-700 hover:underline block py-1.5"
                          >
                            {formatTocLabel(idx, item.title)}
                          </a>
                        </li>
                      ))}
                    </ol>
                  </nav>
                </div>
              )}

              {/* Policy Body - Flat UI */}
              <div className="pt-2 space-y-8">{children}</div>
            </article>

            {/* Sidebar Navigation */}
            <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
              {/* Desktop Table of Contents */}
              {tableOfContents && tableOfContents.length > 0 && (
                <div className="hidden lg:block rounded-none border border-slate-200/90 bg-white p-5 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                    <BookOpen className="h-3.5 w-3.5 text-brand-600" />
                    <span>Mục lục trang này</span>
                  </h3>
                  <nav aria-label="Mục lục trang">
                    <ol className="list-none space-y-1.5 text-xs text-slate-600">
                      {tableOfContents.map((item, idx) => (
                        <li key={item.id}>
                          <a
                            href={`#${item.id}`}
                            className="hover:text-brand-700 hover:underline line-clamp-1 py-0.5 block"
                          >
                            {formatTocLabel(idx, item.title)}
                          </a>
                        </li>
                      ))}
                    </ol>
                  </nav>
                </div>
              )}

              {/* Decree 248 Policies Links in exact legal order */}
              <div className="rounded-none border border-slate-200/90 bg-white p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 border-b border-slate-100 pb-2">
                  Chính sách công khai (Điều 4 – 16)
                </h3>
                <nav aria-label="Danh mục chính sách theo Nghị định 248" className="space-y-1 text-xs">
                  {DECREE_248_POLICIES.map((policy) => {
                    const isActive = pathname === policy.href;
                    const Icon = SIDEBAR_ICONS[policy.href] ?? Scale;
                    return (
                      <Link
                        key={policy.href}
                        href={policy.href}
                        className={`control flex items-center justify-between gap-2 px-3 transition font-medium ${
                          isActive
                            ? 'bg-brand-50 text-brand-800 font-semibold border border-brand-200/70'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-brand-600' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">
                            <span className="text-[10px] font-mono text-slate-400 mr-1">
                              {policy.article}:
                            </span>
                            {policy.label}
                          </span>
                        </div>
                        <ChevronRight className="h-3 w-3 text-slate-300 shrink-0" />
                      </Link>
                    );
                  })}
                </nav>

                <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3 pb-1">
                    Hỗ trợ bổ sung
                  </div>
                  {SUPPLEMENTAL_NAV_LINKS.map((link) => {
                    const isActive = pathname === link.href;
                    const Icon = link.icon;
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        className={`control flex items-center justify-between gap-2 px-3 transition font-medium ${
                          isActive
                            ? 'bg-brand-50 text-brand-800 font-semibold border border-brand-200/70'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-brand-600' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{link.label}</span>
                        </div>
                        <ChevronRight className="h-3 w-3 text-slate-300 shrink-0" />
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Support Contact Box */}
              <div className="rounded-none border border-slate-200/90 bg-white p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <HelpCircle className="h-3.5 w-3.5 text-brand-600" />
                  <span>Cần hỗ trợ giải đáp?</span>
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Nếu bạn có bất kỳ câu hỏi nào về chính sách, điều khoản hoặc quy trình giao dịch,
                  hãy liên hệ với chúng tôi:
                </p>
                {(legal.businessInfo.contactEmail || legal.businessInfo.contactPhone) && (
                  <div className="space-y-1.5 text-xs text-slate-600 pt-0.5">
                    {legal.businessInfo.contactPhone && (
                      <div className="flex items-center gap-2">
                        <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <a
                          href={`tel:${legal.businessInfo.contactPhone}`}
                          className="font-medium hover:text-brand-700 hover:underline"
                        >
                          {legal.businessInfo.contactPhone}
                        </a>
                      </div>
                    )}
                    {legal.businessInfo.contactEmail && (
                      <div className="flex items-center gap-2">
                        <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <a
                          href={`mailto:${legal.businessInfo.contactEmail}`}
                          className="font-medium hover:text-brand-700 hover:underline break-all"
                        >
                          {legal.businessInfo.contactEmail}
                        </a>
                      </div>
                    )}
                  </div>
                )}
                <div>
                  <SupportContactLinks className="w-full" />
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
