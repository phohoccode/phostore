'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ShieldCheck, User, LogOut, ArrowRight, Menu, X } from 'lucide-react';
import {
  fetchCustomerSession,
  logoutCustomer,
  CustomerSessionData,
} from '@/lib/customer-auth-client';

export function CustomerHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<CustomerSessionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCustomerSession()
      .then((data) => {
        if (active) {
          setSession(data);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setSession({ authenticated: false });
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleLogout = async () => {
    try {
      await logoutCustomer(session?.csrfToken);
      setSession({ authenticated: false });
      router.push('/login');
      router.refresh();
    } catch {
      // Fallback reload if logout needs refresh
      window.location.href = '/login';
    }
  };

  const isAccountActive = pathname.startsWith('/account');

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5 transition hover:opacity-90">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 font-bold text-white shadow-sm shadow-brand-500/20">
            P
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-base font-bold tracking-tight text-slate-900">PhoStore</span>
              <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand-700 border border-brand-200/60">
                Customer
              </span>
            </div>
            <span className="text-[10px] text-slate-400">Tài khoản & Xác thực</span>
          </div>
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-2 sm:flex">
          <Link
            href="/"
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              pathname === '/'
                ? 'bg-slate-100 text-slate-900 font-semibold'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            Trang chủ
          </Link>

          <Link
            href="/products"
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              pathname.startsWith('/products')
                ? 'bg-brand-50 text-brand-800 font-semibold border border-brand-200/80'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            Sản phẩm
          </Link>

          {!isLoading && session?.authenticated ? (
            <div className="flex items-center gap-2">
              <Link
                href="/account/orders"
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  pathname.startsWith('/account/orders')
                    ? 'bg-brand-50 text-brand-800 font-semibold border border-brand-200/80'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                Đơn hàng
              </Link>
              <Link
                href="/account/purchases"
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  pathname.startsWith('/account/purchases')
                    ? 'bg-brand-50 text-brand-800 font-semibold border border-brand-200/80'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                Đã mua
              </Link>
              <Link
                href="/account"
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  isAccountActive &&
                  !pathname.startsWith('/account/orders') &&
                  !pathname.startsWith('/account/purchases')
                    ? 'bg-brand-50 text-brand-800 border border-brand-200/80'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <User className="h-3.5 w-3.5 text-brand-600" />
                <span className="max-w-[150px] truncate">
                  {session.email || `ID: ${session.customerId?.slice(0, 8)}`}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 active:scale-95"
              >
                <LogOut className="h-3.5 w-3.5 text-slate-400" />
                <span>Đăng xuất</span>
              </button>
            </div>
          ) : !isLoading ? (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  pathname === '/login'
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="flex items-center gap-1 rounded-lg bg-brand-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-600 active:scale-95"
              >
                <span>Tạo tài khoản</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ) : null}
        </nav>

        {/* Mobile menu trigger */}
        <div className="flex sm:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile menu dropdown */}
      {mobileMenuOpen && (
        <div className="border-b border-slate-200 bg-white px-4 py-3 sm:hidden">
          <div className="flex flex-col gap-2">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Trang chủ
            </Link>
            <Link
              href="/products"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cửa hàng sản phẩm
            </Link>
            {session?.authenticated ? (
              <>
                <Link
                  href="/account"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm font-medium text-brand-800"
                >
                  <User className="h-4 w-4 text-brand-600" />
                  <span className="truncate">
                    {session.email || `Khách hàng #${session.customerId?.slice(0, 8)}`}
                  </span>
                </Link>
                <Link
                  href="/account/orders"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Lịch sử đơn hàng
                </Link>
                <Link
                  href="/account/purchases"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Sản phẩm đã mua
                </Link>
                <Link
                  href="/account/connections"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Liên kết tài khoản
                </Link>
                <Link
                  href="/account/security"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Bảo mật & Đổi mật khẩu
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void handleLogout();
                  }}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 text-left"
                >
                  <LogOut className="h-4 w-4 text-rose-500" />
                  <span>Đăng xuất</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg bg-brand-500 px-3 py-2 text-center text-sm font-semibold text-white hover:bg-brand-600"
                >
                  Tạo tài khoản
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
