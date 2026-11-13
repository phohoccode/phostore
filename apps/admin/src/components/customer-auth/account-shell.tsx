'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { User, Shield, Send, ArrowLeft } from 'lucide-react';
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
      label: 'Tổng quan tài khoản',
      icon: User,
      exact: true,
    },
    {
      href: '/account/security',
      label: 'Bảo mật & Đăng nhập',
      icon: Shield,
      exact: false,
    },
    {
      href: '/account/telegram',
      label: 'Liên kết Telegram',
      icon: Send,
      exact: false,
    },
  ];

  const isActive = (item: (typeof navItems)[0]) => {
    if (item.exact) {
      return pathname === item.href;
    }
    return pathname.startsWith(item.href);
  };

  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col">
      <CustomerHeader />

      <main className="flex-1 py-6 sm:py-10">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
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
                <span className="text-xs font-medium text-brand-600">Khu vực tài khoản</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
              {description && <p className="mt-1 text-xs sm:text-sm text-slate-500">{description}</p>}
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="mb-6 border-b border-slate-200">
            <nav className="flex space-x-2 sm:space-x-4 overflow-x-auto pb-px" aria-label="Account navigation">
              {navItems.map((item) => {
                const active = isActive(item);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition ${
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

      <footer className="border-t border-slate-200/80 bg-white py-6 text-center text-xs text-slate-400">
        <p>© PhoStore. Nền tảng phân phối tài nguyên số dành cho nhà phát triển.</p>
      </footer>
    </div>
  );
}

