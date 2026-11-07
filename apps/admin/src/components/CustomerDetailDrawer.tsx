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
  Loader2,
} from 'lucide-react';
import { Portal } from './Portal';
import { OrderStatusBadge } from './StatusBadge';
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

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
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
          className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-lg max-h-[90vh] sm:max-h-full sm:h-full bg-white shadow-2xl flex flex-col border-t border-slate-200 sm:border-t-0 sm:border-l sm:border-slate-200 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col bg-slate-50/60 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">Chi tiết khách hàng</h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      <ShieldCheck className="w-3 h-3 text-emerald-600" />
                      <span>
                        {identityState === 'REDACTED' ? 'PII Đã ẩn' : 'ID đã che một phần'}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
                    <span className="font-mono text-slate-700 truncate max-w-[240px]">
                      {customerDetail?.customerRef ?? customer.id}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRef}
                      title="Sao chép mã hồ sơ"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copiedRef && (
                      <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                        Đã chép!
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng chi tiết khách hàng"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all hover:scale-105 active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {isLoadingDetail && (
                <div className="flex flex-col items-center justify-center py-12 text-slate-400 space-y-3">
                  <Loader2 className="w-7 h-7 animate-spin text-brand-600" />
                  <p className="text-xs">Đang tải hồ sơ giao dịch chi tiết...</p>
                </div>
              )}

              {!isLoadingDetail && (
                <>
                  {/* Customer Identity Card */}
                  <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <User className="w-4 h-4 text-slate-500" />
                      Thông tin tài khoản & bảo mật
                    </h4>
                    <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                      <div>
                        <span className="text-slate-400">Định danh Telegram:</span>
                        <p className="font-medium text-slate-800 mt-0.5 flex items-center gap-1">
                          <span className="text-slate-600">
                            {customerDetail?.telegramIdMasked ?? customer.telegramId}
                          </span>
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Tên Telegram:</span>
                        <p className="font-medium text-slate-800 mt-0.5">
                          {customerDetail?.displayName || customer.customerLabel}
                        </p>
                        {identityState === 'NOT_COLLECTED' && (
                          <p className="text-slate-500 mt-0.5">Chưa có tên Telegram</p>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-400">Username:</span>
                        <p className="font-medium text-slate-800 mt-0.5">
                          {identityState === 'REDACTED'
                            ? 'Bảo mật PII'
                            : customerDetail?.username || 'Chưa có username'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Ngày tạo hồ sơ:</span>
                        <p className="font-medium text-slate-700 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>
                            {customer.lastOrderAt ? formatDateTimeVi(customer.lastOrderAt) : '—'}
                          </span>
                        </p>
                      </div>
                      <div className="col-span-2 pt-1 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                        <span>Chính sách quyền riêng tư:</span>
                        <span className="text-emerald-700 font-medium">
                          Bảo vệ định danh người mua
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Financial & Order Metric KPIs */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                      <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <ShoppingBag className="w-3.5 h-3.5 text-slate-400" />
                        Tổng đơn hàng
                      </span>
                      <p className="text-lg font-bold text-slate-900">
                        {customerDetail ? customerDetail.orderCount : customer.totalOrders}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Đã thanh toán: {customerDetail ? customerDetail.paidOrderCount : '—'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-1">
                      <span className="text-[11px] text-emerald-800 flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                        Chi tiêu đơn thật
                      </span>
                      <p className="text-lg font-bold text-emerald-700">
                        {formatCurrencyVnd(
                          customerDetail ? customerDetail.liveSpendVnd : customer.totalSpentVnd,
                          'Chưa xác định',
                        )}
                      </p>
                      <p className="text-[10px] text-emerald-600/80">
                        Đã giao:{' '}
                        {customerDetail ? `${customerDetail.deliveredOrderCount} đơn` : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Recent Orders List */}
                  <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <ShoppingBag className="w-4 h-4 text-slate-500" />
                        Đơn hàng gần nhất
                      </h4>
                      {customerDetail?.recentOrders && customerDetail.recentOrders.length > 0 && (
                        <Link
                          href={`/orders?search=${encodeURIComponent(customer.id)}`}
                          className="text-[11px] text-brand-600 hover:text-brand-700 font-semibold flex items-center gap-1"
                        >
                          <span>Xem tất cả</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>

                    {!customerDetail?.recentOrders || customerDetail.recentOrders.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        Chưa có lịch sử đơn hàng nào trong hệ thống.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {customerDetail.recentOrders.map((order: AdminOrderDto) => (
                          <div key={order.id} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-slate-900">
                                  {order.publicCode}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyOrderCode(order.publicCode)}
                                  title="Sao chép mã đơn"
                                  className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                {copiedOrderCode === order.publicCode && (
                                  <span className="text-[9px] text-emerald-600 font-medium">
                                    Đã chép
                                  </span>
                                )}
                              </div>
                              <OrderStatusBadge status={order.orderState as any} />
                            </div>

                            <div className="flex items-center justify-between text-xs text-slate-600">
                              <span className="truncate max-w-[220px] text-slate-700">
                                {order.productTitle || 'Sản phẩm số'}
                              </span>
                              <span className="font-semibold text-slate-900 shrink-0">
                                {formatCurrencyVnd(order.amountVnd, '—')}
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatShortDateTimeVi(order.createdAt)}
                              </span>
                              <Link
                                href={`/orders?search=${encodeURIComponent(order.publicCode)}`}
                                className="inline-flex items-center gap-0.5 text-brand-600 hover:text-brand-700 font-medium text-[10px]"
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
