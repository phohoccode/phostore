import Link from 'next/link';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { ArrowRight, ShieldCheck, User, Store, Lock } from 'lucide-react';

export const dynamic = 'force-static';

export default function CustomerHomePage() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col">
      <CustomerHeader />

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 py-12">
        <div className="w-full max-w-xl rounded-3xl border border-slate-200/90 bg-white p-8 sm:p-10 shadow-card text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 border border-brand-200 shadow-xs mb-5">
            <Store className="h-7 w-7" />
          </div>

          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-600">PhoStore Digital Goods</p>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Nền tảng tài nguyên số cho Developer
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600 max-w-md mx-auto">
            Hệ thống xác thực khách hàng hỗ trợ đăng nhập Email bảo mật và đồng bộ định danh tài khoản Telegram Bot.
          </p>

          <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <Link
              href="/login"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-600 active:scale-[0.99]"
            >
              <User className="h-4 w-4" />
              <span>Đăng nhập khách hàng</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/register"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-[0.99]"
            >
              <span>Tạo tài khoản mới</span>
            </Link>
          </div>

          <div className="mt-10 border-t border-slate-100 pt-6 flex items-center justify-center gap-4 text-xs text-slate-500">
            <Link
              href="/account"
              className="hover:text-brand-600 hover:underline transition"
            >
              Khu vực tài khoản
            </Link>
            <span>•</span>
            <Link
              href="/admin/login"
              className="inline-flex items-center gap-1 hover:text-slate-800 transition"
            >
              <Lock className="h-3 w-3 text-slate-400" />
              <span>Cổng quản trị viên</span>
            </Link>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 bg-white py-6 text-center text-xs text-slate-400">
        <p>© PhoStore. Nền tảng phân phối tài nguyên số dành cho nhà phát triển.</p>
      </footer>
    </div>
  );
}
