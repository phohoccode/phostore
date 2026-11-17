'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  X,
  User,
  ShoppingBag,
  ShieldCheck,
  Clock,
  Copy,
  ExternalLink,
  CreditCard,
  PackageCheck,
  CheckCircle2,
} from 'lucide-react';
import { Portal } from './Portal';
import { OrderStatusBadge, ChannelBadge } from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { useScrollLock } from '@/lib/scroll-lock';
import { AdminCustomer } from '@/types/dashboard-view';
import type { AdminCustomerDetail, AdminOrderDto } from '@sumistore/contracts';
import { formatCurrencyVnd, formatDateTimeVi, formatShortDateTimeVi } from '@/lib/formatters';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';

interface CustomerDetailDrawerProps {
  customer: AdminCustomer | null;
  customerDetail: AdminCustomerDetail | null;
  isLoadingDetail: boolean;
  isOpen: boolean;
  onClose: () => void;
}

export function CustomerDetailDrawer({
  customer,
  customerDetail,
  isLoadingDetail,
  isOpen,
  onClose,
}: CustomerDetailDrawerProps) {
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedOrderCode, setCopiedOrderCode] = useState<string | null>(null);
  const copy = useAdminClipboard();

  useScrollLock(isOpen);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !customer) return null;
  const identityState = customerDetail?.identityState ?? customer.identityState;

  const handleCopyRef = async () => {
    const textToCopy = customerDetail?.customerRef || customer.id;
    if (textToCopy) {
      if (await copy(textToCopy)) {
        setCopiedRef(true);
        setTimeout(() => setCopiedRef(false), 2000);
      }
    }
  };

  const handleCopyOrderCode = async (code: string) => {
    if (await copy(code)) {
      setCopiedOrderCode(code);
      setTimeout(() => setCopiedOrderCode(null), 2000);
    }
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết khách hàng"
      >
        {/* Backdrop */}
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-lg max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 shadow-2xl dark:shadow-[-20px_0_50px_rgba(0,0,0,0.85)] flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 dark:ring-1 dark:ring-white/10 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Chi tiết khách hàng</h3>
                    <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-full">
                      <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="whitespace-nowrap">
                        {identityState === 'REDACTED' ? 'PII Đã ẩn' : 'ID đã che một phần'}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[240px]">
                      {customerDetail?.customerRef ?? customer.id}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRef}
                      title="Sao chép mã hồ sơ"
                      className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copiedRef && (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium animate-fade-in">
                        Đã chép!
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng chi tiết khách hàng"
                  className="p-1.5 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all hover:scale-105 active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {isLoadingDetail ? (
                <DrawerDetailLoadingSkeleton type="customer" />
              ) : (
                <>
                  {/* Customer Identity Card */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3 bg-white dark:bg-slate-800/50 shadow-xs">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                      <User className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      Thông tin tài khoản & bảo mật
                    </h4>
                    <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                      <div>
                        <span className="text-slate-400 dark:text-slate-500">Định danh Telegram:</span>
                        <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5 flex items-center gap-1">
                          <span className="text-slate-600 dark:text-slate-400">
                            {customerDetail?.telegramIdMasked ?? customer.telegramId}
                          </span>
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 dark:text-slate-500">Tên Telegram:</span>
                        <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                          {customerDetail?.displayName || customer.customerLabel}
                        </p>
                        {identityState === 'NOT_COLLECTED' && (
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5">Chưa có tên Telegram</p>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-400 dark:text-slate-500">Username:</span>
                        <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                          {identityState === 'REDACTED'
                            ? 'Bảo mật PII'
                            : customerDetail?.username || 'Chưa có username'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 dark:text-slate-500">Ngày tạo hồ sơ:</span>
                        <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                          <span>
                            {customer.lastOrderAt ? formatDateTimeVi(customer.lastOrderAt) : '—'}
                          </span>
                        </p>
                      </div>
                      <div className="col-span-2 pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Chính sách quyền riêng tư:</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          Bảo vệ định danh người mua
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Financial & Order Metric KPIs */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <ShoppingBag className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                        Tổng đơn hàng
                      </span>
                      <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {customerDetail ? customerDetail.orderCount : customer.totalOrders}
                      </p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500">
                        Đã thanh toán: {customerDetail ? customerDetail.paidOrderCount : '—'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 space-y-1">
                      <span className="text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Chi tiêu đơn thật
                      </span>
                      <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCurrencyVnd(
                          customerDetail ? customerDetail.liveSpendVnd : customer.totalSpentVnd,
                          'Chưa xác định',
                        )}
                      </p>
                      <p className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80">
                        Đã giao:{' '}
                        {customerDetail ? `${customerDetail.deliveredOrderCount} đơn` : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Recent Orders List */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3 bg-white dark:bg-slate-800/50 shadow-xs">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                        <ShoppingBag className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                        Đơn hàng gần nhất
                      </h4>
                      {customerDetail?.recentOrders && customerDetail.recentOrders.length > 0 && (
                        <Link
                          href={`/admin/orders?search=${encodeURIComponent(customer.id)}`}
                          className="text-[11px] text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 font-semibold flex items-center gap-1"
                        >
                          <span>Xem tất cả</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>

                    {!customerDetail?.recentOrders || customerDetail.recentOrders.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
                        Chưa có lịch sử đơn hàng nào trong hệ thống.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {customerDetail.recentOrders.map((order: AdminOrderDto) => (
                          <div key={order.id} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {order.publicCode}
                                </span>
                                <ChannelBadge channel={order.channel} short />
                                <button
                                  type="button"
                                  onClick={() => handleCopyOrderCode(order.publicCode)}
                                  title="Sao chép mã đơn"
                                  className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                {copiedOrderCode === order.publicCode && (
                                  <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-medium">
                                    Đã chép
                                  </span>
                                )}
                              </div>
                              <OrderStatusBadge status={order.orderState as any} />
                            </div>

                            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                              <span className="truncate max-w-[220px] text-slate-700 dark:text-slate-300">
                                {order.productTitle || 'Sản phẩm số'}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                                {formatCurrencyVnd(order.amountVnd, '—')}
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 pt-0.5">
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatShortDateTimeVi(order.createdAt)}
                              </span>
                              <Link
                                href={`/admin/orders?search=${encodeURIComponent(order.publicCode)}`}
                                className="inline-flex items-center gap-0.5 text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 font-medium text-[10px]"
                              >
                                <span>Chi tiết</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
