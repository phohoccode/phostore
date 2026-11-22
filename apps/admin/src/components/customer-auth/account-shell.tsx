'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingBag,
  Wallet,
  Link2,
  ShieldCheck,
  Settings,
  ArrowLeft,
} from 'lucide-react';
import { CustomerHeader } from './customer-header';

interface AccountShellProps {
  children: React.ReactNode;
  title: string;
  description?: string;
}

export function AccountShell({ children, title, description }: AccountShellProps) {
  const pathname = usePathname();

  const navItems = [
    {
      href: '/account',
      label: 'Tổng quan',
      icon: LayoutDashboard,
      exact: true,
    },
    {
      href: '/account/orders',
      label: 'Đơn hàng',
      icon: ShoppingBag,
      exact: false,
    },
    {
      href: '/account/wallet',
      label: 'Ví PhoStore',
      icon: Wallet,
      exact: false,
    },
    {
      href: '/account/connections',
      label: 'Liên kết',
      icon: Link2,
      exact: false,
    },
    {
      href: '/account/security',
      label: 'Bảo mật',
      icon: ShieldCheck,
      exact: false,
    },
    {
      href: '/account/settings',
      label: 'Cài đặt',
      icon: Settings,
      exact: false,
    },
  ];

  const isActive = (item: (typeof navItems)[0]) => {
    if (item.exact) {
      return pathname === item.href;
    }
    if (item.href === '/account/connections' && pathname.startsWith('/account/telegram')) {
      return true;
    }
    return pathname.startsWith(item.href);
  };

  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />

      <main className="flex-1 py-6 sm:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          {/* Header & Back link */}
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 transition"
                >
                  <ArrowLeft className="h-3 w-3" />
                  <span>Trang chủ</span>
                </Link>
                <span className="text-slate-300">/</span>
                <span className="text-xs font-medium text-brand-600">Khu vực khách hàng</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
              {description && (
                <p className="mt-1 text-xs sm:text-sm text-slate-500">{description}</p>
              )}
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="mb-6 border-b border-slate-200">
            <nav
              className="flex space-x-1 sm:space-x-2 overflow-x-auto pb-px scrollbar-none"
              aria-label="Account navigation"
            >
              {navItems.map((item) => {
                const active = isActive(item);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 sm:gap-2 whitespace-nowrap border-b-2 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs sm:text-sm font-semibold transition ${
                      active
                        ? 'border-brand-500 text-brand-700 bg-brand-50/50 rounded-t-lg'
                        : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-brand-600' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Tab Content */}
          <div className="transition-all">{children}</div>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 bg-white py-6 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>
            © {new Date().getFullYear()} PhoStore. Bản quyền nội dung & phần mềm thuộc PhoStore.
          </p>
          <div className="flex items-center gap-4 text-xs">
            <Link href="/" className="hover:text-slate-900 transition">
              Cửa hàng
            </Link>
            <span className="text-slate-300">•</span>
            <Link href="/account/orders" className="hover:text-slate-900 transition">
              Tra cứu đơn hàng
            </Link>
            <span className="text-slate-300">•</span>
            <Link href="/policies/terms" className="hover:text-slate-900 transition">
              Điều khoản
            </Link>
            <span className="text-slate-300">•</span>
            <Link href="/policies/privacy" className="hover:text-slate-900 transition">
              Bảo mật
            </Link>
            <span className="text-slate-300">•</span>
            <a
              href="https://t.me/phohoccode"
              target="_blank"
              rel="noreferrer"
              className="text-brand-600 hover:text-brand-700 font-medium"
            >
              Hỗ trợ Telegram
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
