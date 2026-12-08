import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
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
  BookOpen,
  ArrowRight,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';
import { StatusBadge } from '@/components/Badge';
import { DECREE_248_POLICIES } from '@/config/site-legal';

export const metadata: Metadata = {
  title: 'Trung tâm Chính sách & Quy định công khai | PhoStore',
  description:
    'Tổng hợp đầy đủ các nội dung công khai theo đúng trình tự Chương II (Điều 4 đến Điều 16) Nghị định số 248/2026/NĐ-CP trên nền tảng thương mại điện tử kinh doanh trực tiếp PhoStore.',
};

const POLICY_ICONS: Record<string, LucideIcon> = {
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

const SUPPORT_RESOURCES = [
  {
    href: '/policies/warranty',
    title: 'Chính sách bảo hành & hỗ trợ kỹ thuật',
    description:
      'Thời hạn và phạm vi hỗ trợ kỹ thuật, khắc phục sự cố tài khoản và bản quyền trong suốt thời gian sử dụng.',
    icon: ShieldCheck,
    badge: 'Hỗ trợ sau bán',
  },
  {
    href: '/guide/purchase',
    title: 'Hướng dẫn mua hàng & nhận sản phẩm',
    description:
      'Cẩm nang chi tiết từng bước đặt mua, thanh toán VietQR / Số dư ví và tiếp nhận tài nguyên số tức thì.',
    icon: BookOpen,
    badge: 'Hướng dẫn thao tác',
  },
];

export default function PoliciesIndexPage() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans bg-surface-bg">
      <CustomerHeader />

      <main className="flex-1">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-10 space-y-8">
          {/* Breadcrumb */}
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
            <span className="text-brand-700 font-semibold min-w-0 break-words">
              Trung tâm Chính sách &amp; Quy định công khai
            </span>
          </nav>

          {/* Header */}
          <div className="border-b border-slate-200/80 pb-6 space-y-3">
            <StatusBadge tone="brand">Chương II (Điều 4 – Điều 16) • Nghị định 248/2026/NĐ-CP</StatusBadge>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-900">
              Nội dung công khai &amp; Chính sách giao dịch
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-3xl">
              Toàn bộ thông tin và chính sách bắt buộc của nền tảng thương mại điện tử kinh doanh
              trực tiếp PhoStore được sắp xếp theo đúng bố cục, trình tự Chương II Nghị định số
              248/2026/NĐ-CP ngày 30/6/2026 quy định chi tiết một số điều của Luật Thương mại điện
              tử số 122/2025/QH15.
            </p>
          </div>

          {/* Grid of 12 Mandatory Decree 248 Policies in EXACT order */}
          <section aria-label="Danh mục chính sách công khai theo Nghị định 248/2026/NĐ-CP" className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              12 nội dung công khai bắt buộc (sắp xếp theo đúng trình tự Điều 4 → Điều 16)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {DECREE_248_POLICIES.map((policy, index) => {
                const Icon = POLICY_ICONS[policy.href] ?? Scale;
                return (
                  <Link
                    key={policy.href}
                    href={policy.href}
                    className="group rounded-none border border-slate-200/90 bg-white p-5 space-y-3 hover:border-brand-500/50 transition flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-none bg-brand-50 text-brand-700 border border-brand-200/60 group-hover:bg-brand-500 group-hover:text-white transition shrink-0">
                          <Icon className="h-5 w-5" />
                        </div>
                        <span className="inline-flex items-center h-5 text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-slate-100 rounded-none px-2 leading-none">
                          {index + 1}. {policy.badge}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900 group-hover:text-brand-700 transition">
                        {policy.title}
                      </h3>

                      <p className="text-xs text-slate-500 leading-relaxed line-clamp-3">
                        {policy.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-brand-700 group-hover:text-brand-800">
                      <span>Xem chi tiết nội dung</span>
                      <ArrowRight className="h-4 w-4 transform group-hover:translate-x-1 transition" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Supplemental customer support resources */}
          <section aria-label="Tài liệu hỗ trợ bổ sung" className="space-y-4 pt-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Tài liệu hướng dẫn &amp; bảo hành bổ sung
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {SUPPORT_RESOURCES.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group rounded-none border border-slate-200/90 bg-white p-5 space-y-3 hover:border-brand-500/50 transition flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-9 w-9 items-center justify-center rounded-none bg-slate-50 text-slate-700 border border-slate-200/80 group-hover:bg-brand-500 group-hover:text-white transition shrink-0">
                          <Icon className="h-4 w-4" />
                        </div>
                        <span className="inline-flex items-center h-5 text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-100 rounded-none px-2 leading-none">
                          {item.badge}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-brand-700 transition">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-500 leading-relaxed">{item.description}</p>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-brand-700 group-hover:text-brand-800">
                      <span>Xem chi tiết</span>
                      <ArrowRight className="h-4 w-4 transform group-hover:translate-x-1 transition" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Help Banner */}
          <div className="rounded-none border border-slate-200/90 bg-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-xl">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Bạn cần hỗ trợ thêm thông tin hoặc giải đáp thắc mắc?
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Đội ngũ kỹ thuật viên PhoStore luôn sẵn sàng giải đáp các vấn đề liên quan đến giao
                dịch, đối soát đơn hàng và bảo hành tài nguyên số.
              </p>
            </div>
            <div>
              <SupportContactLinks className="shrink-0" />
            </div>
          </div>
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
