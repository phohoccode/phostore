'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  CreditCard,
  Truck,
  Users,
  Wallet,
  Landmark,
  Settings,
  X,
  Bot,
  Megaphone,
  Tag,
} from 'lucide-react';
import { lockBodyScroll } from '@/lib/scroll-lock';
import Image from 'next/image';

interface AdminSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  attentionCount?: number;
  paymentReviewCount?: number;
  fulfillmentAttentionCount?: number;
  isLowBalance?: boolean;
}

export function AdminSidebar({
  isOpen,
  onClose,
  attentionCount = 0,
  paymentReviewCount = 0,
  fulfillmentAttentionCount = 0,
  isLowBalance = false,
}: AdminSidebarProps) {
  const pathname = usePathname();

  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) onClose();
    }
    let unlock: (() => void) | null = null;
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      if (window.innerWidth < 1024) {
        unlock = lockBodyScroll();
      }
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (unlock) unlock();
    };
  }, [isOpen, onClose]);

  const navigation = [
    {
      name: 'Tổng quan',
      href: '/admin',
      icon: LayoutDashboard,
      active: pathname === '/admin' || pathname === '/admin/dashboard',
    },
    {
      name: 'Sản phẩm',
      href: '/admin/products',
      icon: Package,
      active: pathname.startsWith('/admin/products'),
    },
    {
      name: 'Mã giảm giá',
      href: '/admin/discounts',
      icon: Tag,
      active: pathname.startsWith('/admin/discounts'),
    },
    {
      name: 'Đơn hàng',
      href: '/admin/orders',
      icon: ShoppingCart,
      active: pathname.startsWith('/admin/orders'),
      badge: attentionCount > 0 ? attentionCount : undefined,
      badgeColor:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
    },
    {
      name: 'Thanh toán',
      href: '/admin/payments',
      icon: CreditCard,
      active: pathname.startsWith('/admin/payments'),
      badge: paymentReviewCount > 0 ? paymentReviewCount : undefined,
      badgeColor:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
    },
    {
      name: 'Vận hành đơn',
      href: '/admin/fulfillment',
      icon: Truck,
      active: pathname.startsWith('/admin/fulfillment'),
      badge: fulfillmentAttentionCount > 0 ? fulfillmentAttentionCount : undefined,
      badgeColor:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
    },
    {
      name: 'Khách hàng',
      href: '/admin/customers',
      icon: Users,
      active: pathname.startsWith('/admin/customers'),
    },
    {
      name: 'Ví khách hàng',
      href: '/admin/customer-wallets',
      icon: Landmark,
      active: pathname.startsWith('/admin/customer-wallets'),
    },
    {
      name: 'Ví nhà cung cấp',
      href: '/admin/wallet',
      icon: Wallet,
      active: pathname.startsWith('/admin/wallet'),
      badgeColor:
        'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
    },
    {
      name: 'Thông báo',
      href: '/admin/announcements',
      icon: Megaphone,
      active: pathname.startsWith('/admin/announcements'),
    },
    {
      name: 'Cài đặt',
      href: '/admin/settings',
      icon: Settings,
      active: pathname.startsWith('/admin/settings'),
    },
  ];

  return (
    <>
      {/* Mobile overlay backdrop */}
      {isOpen && (
        <div
          role="presentation"
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 lg:hidden animate-dialog-backdrop cursor-pointer"
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 flex flex-col transition-transform duration-280 ease-[cubic-bezier(0.16,1,0.3,1)] lg:translate-x-0 ${
          isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <Link
            href="/admin"
            prefetch={false}
            className="flex items-center gap-2.5 group"
            onClick={onClose}
          >
            <Image
              src="/icons/admin-icon-192x192.png"
              alt="PhoStore Logo"
              width={36}
              height={36}
              priority
              className="h-9 w-9 rounded-xl shadow-sm shadow-brand-500/20 object-contain"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-900 dark:text-slate-100 tracking-tight text-sm">
                  PhoStore
                </span>
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 font-normal">
                Quản trị bán hàng tự động
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thanh điều hướng"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation list */}
        <nav aria-label="Menu chính" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Menu Quản trị
          </div>
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                prefetch={false}
                onClick={onClose}
                aria-current={item.active ? 'page' : undefined}
                className={`flex min-h-10 items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                  item.active
                    ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-900 dark:text-brand-200 font-semibold border border-brand-200/60 dark:border-brand-800/60 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-transparent hover:border-slate-200 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      item.active
                        ? 'text-brand-600 dark:text-brand-400'
                        : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                    }`}
                  />
                  <span>{item.name}</span>
                </div>
                {item.badge ? (
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${item.badgeColor}`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"
                aria-hidden="true"
              />
              <Bot className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
              PhoStore Bot
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">v1.0</span>
          </div>
        </div>
      </aside>
    </>
  );
}
