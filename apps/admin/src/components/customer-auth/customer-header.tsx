'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ShieldCheck, User, LogOut, ArrowRight, Menu, X, ShoppingBag } from 'lucide-react';
import {
  fetchCustomerSession,
  logoutCustomer,
  CustomerSessionData,
} from '@/lib/customer-auth-client';
import { useCart } from '@/lib/cart-context';

export function CustomerHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<CustomerSessionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { totalQuantity, isLoaded } = useCart();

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
      await logoutCustomer();
      setSession({ authenticated: false });
      router.push('/login');
      router.refresh();
    } catch {
      router.push('/login');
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
          <div>
            <span className="font-extrabold tracking-tight text-slate-900 text-base">PhoStore</span>
            <span className="hidden text-[10px] text-slate-400 font-normal sm:block -mt-1">
              Bản quyền & Công cụ Dev
            </span>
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

          {/* Cart Icon & Quantity Badge */}
          <Link
            href="/cart"
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              pathname.startsWith('/cart')
                ? 'bg-brand-50 text-brand-800 font-semibold border border-brand-200/80'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
            aria-label={`Giỏ hàng ${totalQuantity > 0 ? `(${totalQuantity} sản phẩm)` : ''}`}
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Giỏ hàng</span>
            {isLoaded && totalQuantity > 0 && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white tabular-nums shadow-xs">
                {totalQuantity > 99 ? '99+' : totalQuantity}
              </span>
            )}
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
          ) : (
            <div className="h-8 w-24 rounded-lg bg-slate-100 animate-pulse" />
          )}
        </nav>

        {/* Mobile Actions: Cart Icon + Menu Toggle Button */}
        <div className="flex items-center gap-2 sm:hidden">
          <Link
            href="/cart"
            className="relative p-2 text-slate-600 hover:text-slate-900 transition"
            aria-label={`Giỏ hàng ${totalQuantity > 0 ? `(${totalQuantity} sản phẩm)` : ''}`}
          >
            <ShoppingBag className="h-5 w-5" />
            {isLoaded && totalQuantity > 0 && (
              <span className="absolute top-1 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white tabular-nums shadow-xs">
                {totalQuantity > 99 ? '99+' : totalQuantity}
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 text-slate-600 hover:text-slate-900"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="border-b border-slate-200 bg-white px-4 py-4 sm:hidden">
          <div className="flex flex-col space-y-2">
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
            <Link
              href="/cart"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-brand-600" />
                <span>Giỏ hàng</span>
              </div>
              {isLoaded && totalQuantity > 0 && (
                <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">
                  {totalQuantity}
                </span>
              )}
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
                  href="/account/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cài đặt tài khoản
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Đăng xuất</span>
                </button>
              </>
            ) : (
              <div className="pt-2 border-t border-slate-100 flex flex-col space-y-2">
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
                  className="rounded-lg bg-brand-500 px-3 py-2 text-center text-sm font-semibold text-white shadow-sm hover:bg-brand-600"
                >
                  Tạo tài khoản mới
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
