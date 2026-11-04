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
  Settings,
  X,
  Bot,
  ExternalLink,
} from 'lucide-react';
import { BotHealthBadge } from './StatusBadge';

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
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      // Lock scroll on mobile when open
      if (window.innerWidth < 1024) {
        document.body.style.overflow = 'hidden';
      }
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  const navigation = [
    {
      name: 'Tổng quan',
      href: '/',
      icon: LayoutDashboard,
      active: pathname === '/' || pathname === '/dashboard',
    },
    {
      name: 'Sản phẩm',
      href: '/products',
      icon: Package,
      active: pathname.startsWith('/products'),
    },
    {
      name: 'Đơn hàng',
      href: '/orders',
      icon: ShoppingCart,
      active: pathname.startsWith('/orders'),
      badge: attentionCount > 0 ? attentionCount : undefined,
      badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
    },
    {
      name: 'Thanh toán',
      href: '/payments',
      icon: CreditCard,
      active: pathname.startsWith('/payments'),
      badge: paymentReviewCount > 0 ? paymentReviewCount : undefined,
      badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
    },
    {
      name: 'Vận hành đơn',
      href: '/fulfillment',
      icon: Truck,
      active: pathname.startsWith('/fulfillment'),
      badge: fulfillmentAttentionCount > 0 ? fulfillmentAttentionCount : undefined,
      badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
    },
    {
      name: 'Khách hàng',
      href: '/customers',
      icon: Users,
      active: pathname.startsWith('/customers'),
    },
    {
      name: 'Ví SumiStore',
      href: '/wallet',
      icon: Wallet,
      active: pathname.startsWith('/wallet'),
      badge: isLowBalance ? 'Cảnh báo' : undefined,
      badgeColor: 'bg-rose-100 text-rose-800 border-rose-200',
    },
    {
      name: 'Cài đặt',
      href: '/settings',
      icon: Settings,
      active: pathname.startsWith('/settings'),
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
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-white border-r border-slate-200/90 flex flex-col transition-transform duration-280 ease-[cubic-bezier(0.16,1,0.3,1)] lg:translate-x-0 ${
          isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-5 border-b border-slate-100 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-brand-500 text-white flex items-center justify-center font-bold text-lg shadow-sm shadow-brand-500/20 group-hover:bg-brand-600 transition-colors">
              S
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-900 tracking-tight text-base">
                  SumiStore
                </span>
                <span className="text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 border border-brand-200">
                  Bot
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-normal">
                Quản trị bán hàng tự động
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thanh điều hướng"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Menu Quản trị
          </div>
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={onClose}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  item.active
                    ? 'bg-brand-50/90 text-brand-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      item.active ? 'text-brand-600' : 'text-slate-400 group-hover:text-slate-600'
                    }`}
                  />
                  <span>{item.name}</span>
                </div>
                {item.badge ? (
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${item.badgeColor}`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/60">
          <div className="p-3 rounded-xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5 text-brand-600" />
              SumiStore Bot
            </span>
            <Link
              href="/settings"
              className="text-xs text-brand-600 hover:text-brand-700 font-medium inline-flex items-center gap-0.5"
            >
              Cấu hình <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
}

