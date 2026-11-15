import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  FileText,
  Shield,
  CreditCard,
  Truck,
  RotateCcw,
  ShieldCheck,
  AlertCircle,
  BookOpen,
  ArrowRight,
  ChevronRight,
  Send,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export const metadata: Metadata = {
  title: 'Trung tâm Chính sách & Quy chế hoạt động | PhoStore',
  description:
    'Tổng hợp đầy đủ các chính sách bảo mật, điều khoản sử dụng, chính sách thanh toán, giao nhận, đổi trả và giải quyết khiếu nại tại PhoStore.',
};

const POLICIES_CATALOG = [
  {
    href: '/policies/terms',
    title: 'Điều khoản sử dụng dịch vụ',
    description:
      'Quy chế chung về điều kiện giao dịch điện tử, quyền sở hữu trí tuệ và quyền hạn của các bên.',
    icon: FileText,
    badge: 'Quy chế giao dịch',
  },
  {
    href: '/policies/privacy',
    title: 'Bảo mật dữ liệu cá nhân',
    description:
      'Chính sách thu thập, xử lý và bảo vệ an toàn thông tin cá nhân theo Nghị định số 13/2023/NĐ-CP.',
    icon: Shield,
    badge: 'Bảo vệ riêng tư',
  },
  {
    href: '/policies/payment',
    title: 'Chính sách thanh toán',
    description:
      'Hình thức chuyển khoản ngân hàng quét mã VietQR tự động 24/7 qua cổng trung gian thanh toán payOS.',
    icon: CreditCard,
    badge: 'Giao dịch VietQR',
  },
  {
    href: '/policies/delivery',
    title: 'Giao nhận sản phẩm số',
    description:
      'Quy định về phương thức bàn giao tài nguyên số trực tuyến, tải tệp tin bảo mật (.ZIP) và license key.',
    icon: Truck,
    badge: 'Bàn giao trực tuyến',
  },
  {
    href: '/policies/refund',
    title: 'Đổi trả & Hoàn tiền',
    description:
      'Điều kiện áp dụng đổi mới, hoàn tiền 100% trong trường hợp lỗi kỹ thuật hoặc hết hàng sau khi thanh toán.',
    icon: RotateCcw,
    badge: 'Quyền lợi người mua',
  },
  {
    href: '/policies/warranty',
    title: 'Chính sách bảo hành',
    description:
      'Thời hạn và phạm vi hỗ trợ kỹ thuật, khắc phục sự cố tài khoản và bản quyền trong suốt thời gian sử dụng.',
    icon: ShieldCheck,
    badge: 'Cam kết chất lượng',
  },
  {
    href: '/support/complaints',
    title: 'Giải quyết khiếu nại',
    description:
      'Cơ chế tiếp nhận phản ánh, quy trình đối soát minh bạch và giải quyết tranh chấp trên tinh thần thương lượng.',
    icon: AlertCircle,
    badge: 'Hỗ trợ khách hàng',
  },
  {
    href: '/guide/purchase',
    title: 'Hướng dẫn mua hàng',
    description:
      'Cẩm nang chi tiết từng bước đặt mua, thanh toán chuyển khoản và tiếp nhận tài nguyên số tức thì.',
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
            className="flex items-center gap-1.5 text-xs text-slate-500 overflow-x-auto scrollbar-none py-1"
          >
            <Link href="/" className="hover:text-slate-800 transition shrink-0">
              Trang chủ
            </Link>
            <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
            <span className="text-brand-700 font-semibold truncate shrink-0">
              Trung tâm Chính sách & Quy định
            </span>
          </nav>

          {/* Header */}
          <div className="border-b border-slate-200/80 pb-6 space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50/70 px-3 py-1 text-[11px] font-semibold text-brand-700">
              <span>Quy chế hoạt động sàn TMĐT</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-900">
              Chính sách & Quy định giao dịch
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-3xl">
              Tổng hợp toàn bộ quy chế hoạt động, điều khoản dịch vụ và các cam kết bảo vệ quyền lợi
              người tiêu dùng khi giao dịch trên nền tảng thương mại điện tử PhoStore.
            </p>
          </div>

          {/* Grid of Policies */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {POLICIES_CATALOG.map((policy) => {
              const Icon = policy.icon;
              return (
                <Link
                  key={policy.href}
                  href={policy.href}
                  className="group rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-2xs hover:border-brand-500/50 hover:shadow-subtle transition flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 border border-brand-200/60 group-hover:bg-brand-500 group-hover:text-white transition">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-100 rounded-md px-2 py-0.5">
                        {policy.badge}
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-slate-900 group-hover:text-brand-700 transition">
                      {policy.title}
                    </h2>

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

          {/* Help Banner */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-xl">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Bạn cần hỗ trợ thêm thông tin hoặc giải đáp thắc mắc?
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Đội ngũ kỹ thuật viên PhoStore luôn sẵn sàng giải đáp các vấn đề liên quan đến giao
                dịch, đối soát đơn hàng và bảo hành tài nguyên số 24/7.
              </p>
            </div>
            <div>
              <a
                href="https://t.me/phohoccode"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#2AABEE] px-5 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition active:scale-95 shrink-0"
              >
                <Send className="h-4 w-4" />
                <span>Liên hệ Telegram @phohoccode</span>
              </a>
            </div>
          </div>
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
