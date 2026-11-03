'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Menu,
  Search,
  Bell,
  ShieldCheck,
  ChevronRight,
  User,
  X,
  ExternalLink,
  LogOut,
  Loader2,
  Check,
} from 'lucide-react';
import { INITIAL_ORDERS } from '@/lib/mock-dashboard';
import { formatCurrencyVnd } from '@/lib/formatters';
import { OrderStatusBadge } from './StatusBadge';
import { useAdminAuth } from '@/lib/auth-context';

interface AdminHeaderProps {
  title: string;
  subtitle?: string;
  onOpenSidebar: () => void;
  onSelectOrder?: (orderId: string) => void;
}

export function AdminHeader({
  title,
  subtitle,
  onOpenSidebar,
  onSelectOrder,
}: AdminHeaderProps) {
  const { user, dataMode, setDataMode, logout } = useAdminAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
      setShowUserMenu(false);
    }
  };

  // Quick filter matching orders for mock search
  const filteredOrders = searchQuery.trim()
    ? INITIAL_ORDERS.filter(
        (o) =>
          o.publicCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
          o.customerLabel.toLowerCase().includes(searchQuery.toLowerCase()) ||
          o.productTitle.toLowerCase().includes(searchQuery.toLowerCase())
      ).slice(0, 5)
    : [];

  const attentionOrders = INITIAL_ORDERS.filter(
    (o) => o.status === 'RECONCILING' || o.status === 'PURCHASE_FAILED' || o.status === 'DELIVERY_FAILED' || o.status === 'REFUND_PENDING'
  );

  return (
    <header className="h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200/90 px-4 sm:px-6 sticky top-0 z-30 flex items-center justify-between gap-4">
      {/* Left: Mobile menu toggle & Title/Breadcrumbs */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Mở danh mục điều hướng"
          className="p-2 -ml-1 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 lg:hidden focus:outline-hidden"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
            <span>SumiStore</span>
            <ChevronRight className="w-3 h-3 text-slate-300" />
            <span className="text-slate-600 truncate">{title}</span>
          </div>
          {subtitle && (
            <h1 className="text-sm font-semibold text-slate-800 truncate hidden sm:block">
              {subtitle}
            </h1>
          )}
        </div>
      </div>

      {/* Center: Quick Search Mock */}
      <div className="flex-1 max-w-md hidden md:block relative">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowSearchResults(true);
            }}
            onFocus={() => setShowSearchResults(true)}
            placeholder="Tìm nhanh mã đơn (vd: SMS-261102...), khách hàng..."
            className="w-full pl-9 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:border-brand-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Search Results Dropdown */}
        {showSearchResults && searchQuery.trim() && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setShowSearchResults(false)}
            />
            <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-elevated p-2 z-50 max-h-80 overflow-y-auto space-y-1">
              <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex justify-between">
                <span>Kết quả tìm kiếm demo</span>
                <span className="text-brand-600">{filteredOrders.length} đơn</span>
              </div>
              {filteredOrders.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-500">
                  Không tìm thấy đơn hàng phù hợp với &quot;{searchQuery}&quot;
                </div>
              ) : (
                filteredOrders.map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => {
                      setShowSearchResults(false);
                      if (onSelectOrder) onSelectOrder(order.id);
                    }}
                    className="w-full text-left p-2.5 rounded-xl hover:bg-slate-50 transition-colors border border-transparent hover:border-slate-100 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-brand-700">
                          {order.publicCode}
                        </span>
                        <span className="text-xs text-slate-700 truncate font-medium">
                          {order.customerLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {order.productTitle}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold text-slate-800">
                        {formatCurrencyVnd(order.amountVnd)}
                      </div>
                      <OrderStatusBadge status={order.status} showDot={false} className="text-[10px] py-0" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        )}
      </div>

      {/* Right Actions: Notifications & Profile */}
      <div className="flex items-center gap-2.5">
        {/* Attention orders alert */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowNotifications(!showNotifications)}
            aria-label="Thông báo đơn cần xử lý"
            className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 relative transition-colors"
          >
            <Bell className="w-4 h-4" />
            {attentionOrders.length > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white animate-pulse" />
            )}
          </button>

          {showNotifications && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowNotifications(false)}
              />
              <div className="absolute right-0 top-full mt-2 w-80 bg-white border border-slate-200 rounded-2xl shadow-elevated p-3 z-50 space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-xs font-semibold text-slate-800">
                    Đơn hàng cần xử lý
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    {attentionOrders.length} đơn
                  </span>
                </div>
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {attentionOrders.map((order) => (
                    <Link
                      key={order.id}
                      href={`/orders?focus=${order.id}`}
                      onClick={() => setShowNotifications(false)}
                      className="block p-2 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {order.publicCode}
                        </span>
                        <OrderStatusBadge status={order.status} showDot={false} className="text-[10px] py-0" />
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-1">
                        {order.customerLabel} • {order.productTitle}
                      </p>
                    </Link>
                  ))}
                </div>
                <div className="pt-1 text-center">
                  <Link
                    href="/orders?filter=ATTENTION"
                    onClick={() => setShowNotifications(false)}
                    className="text-xs text-brand-600 hover:text-brand-700 font-medium inline-flex items-center gap-1"
                  >
                    Xem tất cả đơn cần đối soát <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>

        {/* User Profile Pill & Dropdown */}
        <div className="relative pl-2 border-l border-slate-200">
          <button
            type="button"
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="flex items-center gap-2 p-1 rounded-xl hover:bg-slate-100 transition-colors text-left focus:outline-hidden"
          >
            <div className="w-8 h-8 rounded-xl bg-brand-100 text-brand-800 flex items-center justify-center font-bold text-xs border border-brand-200">
              <User className="w-4 h-4 text-brand-700" />
            </div>
            <div className="hidden sm:block">
              <div className="text-xs font-semibold text-slate-800 flex items-center gap-1">
                <span>{user?.name || 'Quản trị viên'}</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-brand-100 text-brand-700 font-mono font-bold">
                  {user?.role || 'ADMIN'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-mono">
                {dataMode === 'LOCAL_REAL_READ' ? 'Local API' : dataMode === 'TEST_WORKFLOW' ? 'Sandbox' : 'Demo Mode'}
              </p>
            </div>
          </button>

          {showUserMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowUserMenu(false)}
              />
              <div className="absolute right-0 top-full mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-elevated p-3 z-50 space-y-2.5">
                <div className="pb-2 border-b border-slate-100">
                  <p className="text-xs font-semibold text-slate-900">{user?.name || 'Quản trị viên'}</p>
                  <p className="text-[11px] text-slate-500 font-mono truncate">{user?.email || 'admin@sumistore.me'}</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-brand-50 text-brand-700 font-semibold border border-brand-200">
                      Quyền: {user?.role || 'ADMIN'} (UI view)
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-1">
                    Nguồn Dữ Liệu
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDataMode('DEMO');
                      setShowUserMenu(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                      dataMode === 'DEMO' ? 'bg-brand-50 text-brand-800 font-medium' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>Dữ liệu mẫu (Demo)</span>
                    {dataMode === 'DEMO' && <Check className="w-3.5 h-3.5 text-brand-600" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDataMode('LOCAL_REAL_READ');
                      setShowUserMenu(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                      dataMode === 'LOCAL_REAL_READ' ? 'bg-blue-50 text-blue-800 font-medium' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>Kết nối Local (:3001)</span>
                    {dataMode === 'LOCAL_REAL_READ' && <Check className="w-3.5 h-3.5 text-blue-600" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDataMode('TEST_WORKFLOW');
                      setShowUserMenu(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                      dataMode === 'TEST_WORKFLOW' ? 'bg-amber-50 text-amber-800 font-medium' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>Sandbox Quy trình</span>
                    {dataMode === 'TEST_WORKFLOW' && <Check className="w-3.5 h-3.5 text-amber-600" />}
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={isLoggingOut}
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                  >
                    {isLoggingOut ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Đang đăng xuất...
                      </>
                    ) : (
                      <>
                        <LogOut className="w-3.5 h-3.5" />
                        Đăng xuất khỏi phiên
                      </>
                    )}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

