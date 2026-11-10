'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  X,
  Clock,
  User,
  ShoppingBag,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  ShieldAlert,
  Info,
  QrCode,
  Lock,
  Truck,
  Send,
  RefreshCw,
} from 'lucide-react';
import { AdminOrder, PurchaseUiState, DeliveryUiState } from '@/types/dashboard-view';
import { formatCurrencyVnd, formatDateTimeVi, PAYMENT_STATE_META } from '@/lib/formatters';
import {
  OrderStatusBadge,
  PurchaseStatusBadge,
  DeliveryStatusBadge,
  PaidUndeliveredBadge,
} from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { Portal } from './Portal';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { friendlyError } from '@/lib/admin-feedback';
import { getPaidUndeliveredReason } from '@/lib/order-view';
import { domainReasonLabel } from '@/lib/admin-display';

interface OrderDetailDrawerProps {
  order: AdminOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onOrderUpdated?: (orderId: string) => void;
  onOpenResolution?: (orderId: string) => void;
}

export function OrderDetailDrawer({
  order,
  isOpen,
  onClose,
  onOrderUpdated,
  onOpenResolution,
}: OrderDetailDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const copy = useAdminClipboard();
  const dataProvider = useAdminDataProvider();
  const { user, handleAuthError } = useAdminAuth();
  const actionLock = React.useRef(false);
  const notifications = useNotifications();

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

  if (!isOpen || !order) return null;

  const handleCopyCode = async () => {
    setCopyError(false);
    try {
      if (!(await copy(order.publicCode))) throw new Error('CLIPBOARD_FAILED');
      setCopied(true);

      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  const isReconciling = order.status === 'RECONCILING';
  const isFailed = order.status === 'PURCHASE_FAILED' || order.status === 'DELIVERY_FAILED';
  const isRefundPending = order.status === 'REFUND_PENDING';
  const paidUndelivered = getPaidUndeliveredReason(order);

  // Map or derive P05 purchase & delivery states
  const computedPurchaseState: PurchaseUiState =
    order.purchaseState ||
    (order.status === 'RECONCILING'
      ? 'RECONCILING'
      : order.status === 'PURCHASE_FAILED'
        ? 'PURCHASE_FAILED'
        : order.status === 'PENDING_PAYMENT'
          ? 'NOT_STARTED'
          : order.status === 'QUEUED'
            ? 'QUEUED'
            : order.status === 'PURCHASING'
              ? 'PURCHASING'
              : order.status === 'PURCHASED' ||
                  order.status === 'DELIVERED' ||
                  order.status === 'DELIVERING'
                ? 'CONFIRMED'
                : 'UNKNOWN');

  const computedDeliveryState: DeliveryUiState =
    order.deliveryState ||
    (order.status === 'DELIVERED'
      ? 'DELIVERED'
      : order.status === 'DELIVERING'
        ? 'DELIVERING'
        : order.status === 'DELIVERY_FAILED'
          ? 'DELIVERY_FAILED'
          : 'NOT_STARTED');

  const canRetryDelivery =
    user?.role === 'OWNER' &&
    !order.detailLoading &&
    order.safeReasonCode !== 'DETAIL_UNAVAILABLE' &&
    computedDeliveryState === 'DELIVERY_FAILED' &&
    computedPurchaseState === 'CONFIRMED' &&
    order.status !== 'DELIVERED';
  const canManualReview =
    user?.role === 'OWNER' &&
    !order.detailLoading &&
    order.safeReasonCode !== 'DETAIL_UNAVAILABLE' &&
    order.paymentMode !== 'TEST' &&
    (order.needsAttention ||
      computedPurchaseState === 'RECONCILING' ||
      computedPurchaseState === 'PURCHASE_FAILED' ||
      computedDeliveryState === 'DELIVERY_FAILED' ||
      !!paidUndelivered) &&
    order.status !== 'DELIVERED';

  const handleManualReview = async () => {
    if (actionLock.current || !order || user?.role !== 'OWNER') return;
    actionLock.current = true;
    setActionLoading('manual-review');
    try {
      await dataProvider.manualReviewFulfillment(order.id);
      notifications.success('manualReview');
      await onOrderUpdated?.(order.id);
    } catch (err: unknown) {
      if (!handleAuthError(err)) notifications.error(err, 'manualReview');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  const handleRetryDelivery = async () => {
    if (actionLock.current || !order || user?.role !== 'OWNER') return;
    actionLock.current = true;
    setActionLoading('retry-delivery');
    try {
      await dataProvider.retryFulfillmentDelivery(order.id);
      notifications.success('retryDelivery');
      await onOrderUpdated?.(order.id);
    } catch (err: unknown) {
      if (!handleAuthError(err)) notifications.error(err, 'retryDelivery');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết đơn hàng"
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
                    <h3 className="text-base font-bold text-slate-900">Chi tiết đơn hàng</h3>
                    {paidUndelivered ? (
                      <PaidUndeliveredBadge order={order} />
                    ) : (
                      <OrderStatusBadge status={order.status} />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-700">{order.publicCode}</span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title="Sao chép mã đơn"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copied && (
                      <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                        Đã chép!
                      </span>
                    )}
                    {copyError && <span role="status">Không thể sao chép</span>}
                    <span>•</span>
                    <span className="flex items-center gap-1 text-slate-400">
                      <Clock className="w-3 h-3" />
                      {formatDateTimeVi(order.createdAt)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng chi tiết đơn hàng"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all hover:scale-105 active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {order.detailLoading ? (
                <DrawerDetailLoadingSkeleton type="order" />
              ) : (
                <>
                  {order.detailError && <p role="alert">{order.detailError}</p>}

              {/* Paid-but-undelivered / Recovery Alert Banner */}
              {paidUndelivered ? (
                <div
                  className={`rounded-2xl p-4 border ring-1 space-y-2.5 ${
                    paidUndelivered.badgeClass.includes('rose')
                      ? 'bg-rose-50/90 border-rose-300 ring-rose-200'
                      : paidUndelivered.badgeClass.includes('amber')
                        ? 'bg-amber-50/90 border-amber-300 ring-amber-200'
                        : 'bg-blue-50/90 border-blue-300 ring-blue-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <ShieldAlert
                      className={`w-4 h-4 shrink-0 ${
                        paidUndelivered.badgeClass.includes('rose')
                          ? 'text-rose-600'
                          : paidUndelivered.badgeClass.includes('amber')
                            ? 'text-amber-700'
                            : 'text-blue-600'
                      }`}
                    />
                    <span>{paidUndelivered.label}</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {paidUndelivered.subtext}
                  </p>
                  {order.errorReason && (
                    <p className="text-[11px] font-medium text-slate-600 bg-white/80 p-2 rounded-lg border border-slate-200/80">
                      Lý do: {domainReasonLabel(order.errorReason)}
                    </p>
                  )}
                </div>
              ) : isReconciling ? (
                <div className="rounded-2xl p-4 bg-amber-50/80 border border-amber-300 ring-1 ring-amber-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                    <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
                    <span>Đơn hàng cần đối soát</span>
                  </div>
                  <p className="text-xs text-amber-800/90 leading-relaxed">
                    Kiểm tra kết quả mua trước khi thao tác tiếp để tránh phát sinh giao dịch trùng.
                  </p>
                </div>
              ) : order.status === 'DELIVERY_FAILED' ? (
                <div className="rounded-2xl p-4 bg-rose-50/90 border border-rose-300 ring-1 ring-rose-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-rose-950 font-bold text-sm">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                    <span>Chưa gửi được hàng cho khách</span>
                  </div>
                  <p className="text-xs text-rose-900 leading-relaxed">
                    Kiểm tra kết quả gửi và khả năng nhận tin của khách.
                  </p>
                </div>
              ) : null}

              {/* Order summary card */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <ShoppingBag className="w-4 h-4 text-slate-500" />
                  Thông tin sản phẩm & thanh toán
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between items-start pb-2 border-b border-slate-100">
                    <div>
                      <div className="font-medium text-slate-800">{order.productTitle}</div>
                      <div className="text-slate-400 text-[11px]">Số lượng: {order.quantity}</div>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-sm text-slate-900">
                        {formatCurrencyVnd(order.amountVnd, 'Chưa xác định')}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                    <div>
                      <span className="text-slate-400">Phương thức thanh toán:</span>
                      <p className="font-medium text-slate-800 flex items-center gap-1 mt-0.5">
                        <QrCode className="w-3.5 h-3.5 text-brand-600" />
                        {order.paymentChannel || 'Chưa xác định'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Mã tham chiếu thanh toán:</span>
                      <p className="font-mono font-medium text-slate-800 mt-0.5">
                        {order.safePaymentRef || 'Chưa có mã tham chiếu'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Trạng thái thanh toán:</span>
                      <p className="font-medium text-slate-700 mt-0.5">
                        {PAYMENT_STATE_META[order.paymentStatus ?? 'UNKNOWN']?.label ||
                          'Chưa xác định'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Lần cập nhật:</span>
                      <p className="font-medium text-slate-700 mt-0.5">
                        {formatDateTimeVi(order.updatedAt || order.createdAt)}
                      </p>
                    </div>
                    {order.errorReason && (
                      <div className="col-span-2 pt-1 border-t border-slate-100">
                        <span className="text-slate-400">Ghi nhận:</span>
                        <p className="font-medium text-amber-800 mt-0.5">
                          {domainReasonLabel(order.errorReason)}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Direct link to /payments */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">Xem chi tiết thanh toán:</span>
                    <Link
                      href={`/payments?search=${order.publicCode}`}
                      onClick={onClose}
                      className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 hover:underline"
                    >
                      Mở trang Thanh toán <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* P05 Fulfillment Status & Deep Link Card */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-brand-600" />
                    Tiến trình Vận hành Đơn
                  </h4>
                  <Link
                    href={`/fulfillment?order=${order.publicCode}`}
                    onClick={onClose}
                    className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 hover:underline"
                  >
                    Mở trang Vận hành <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 text-[11px] block mb-1">Mua SumiStore:</span>
                    <PurchaseStatusBadge status={computedPurchaseState} />
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px] block mb-1">
                      Giao qua Telegram:
                    </span>
                    <DeliveryStatusBadge status={computedDeliveryState} />
                  </div>
                </div>
              </div>

              {/* Customer details card */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <User className="w-4 h-4 text-slate-500" />
                  Thông tin người mua
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Tên hiển thị:</span>
                    <span className="font-medium text-slate-800">{order.customerLabel}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Telegram Chat ID:</span>
                    <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                      {order.customerTgId || 'Chưa cung cấp'}
                    </code>
                  </div>
                </div>
              </div>

              {/* Delivered content if completed */}
              {order.deliveredContent && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                  <h4 className="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Nội dung đã giao cho khách
                  </h4>
                  <div className="p-2.5 rounded-xl bg-white border border-emerald-200 font-mono text-xs text-slate-800 break-all">
                    {order.deliveredContent}
                  </div>
                </div>
              )}

              {/* Persisted order events */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Quy trình xử lý đơn hàng
                </h4>
                <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                  {!order.detailLoading && !order.detailError && !order.timeline?.length && (
                    <p className="text-xs text-slate-500">Chưa có sự kiện xử lý</p>
                  )}
                  {(order.timeline ?? []).map((tl, idx) => {
                    const isDone = tl.status === 'completed';
                    const isFail = tl.status === 'failed';
                    const isCurr = tl.status === 'current';

                    return (
                      <div key={idx} className="relative flex items-start gap-3">
                        <div
                          className={`absolute -left-5 mt-1 w-2.5 h-2.5 rounded-full ring-4 ring-white shrink-0 ${
                            isDone
                              ? 'bg-emerald-500'
                              : isFail
                                ? 'bg-rose-500'
                                : isCurr
                                  ? 'bg-amber-500 animate-ping'
                                  : 'bg-slate-300'
                          }`}
                        />
                        <div className="flex-1 space-y-0.5">
                          <div className="flex items-center justify-between text-xs">
                            <span
                              className={`font-medium ${
                                isDone
                                  ? 'text-slate-800'
                                  : isFail
                                    ? 'text-rose-700 font-semibold'
                                    : isCurr
                                      ? 'text-amber-800 font-semibold'
                                      : 'text-slate-500'
                              }`}
                            >
                              {tl.step}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums">{tl.time}</span>
                          </div>
                          {tl.note && (
                            <p className="text-[11px] text-slate-500 bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                              {tl.note}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
                </>
              )}
            </div>

            {/* Footer actions */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/products?search=${encodeURIComponent(order.productTitle)}`}
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-slate-500" />
                  <span>Kiểm tra tồn kho</span>
                </Link>

                <Link
                  href={`/fulfillment?order=${order.publicCode}`}
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-brand-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  <Truck className="w-3.5 h-3.5 text-brand-600" />
                  <span>Xem xử lý</span>
                </Link>

                {onOpenResolution && (order.status === 'REFUND_PENDING' || order.status === 'RECONCILING' || order.status === 'DELIVERY_FAILED' || order.needsAttention) && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenResolution(order.id);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-purple-600" />
                    <span>Xử lý & Hoàn tiền</span>
                  </button>
                )}

                {canRetryDelivery && (
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={handleRetryDelivery}
                    className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${actionLoading === 'retry-delivery' ? 'animate-spin' : ''}`}
                    />
                    <span>Thử giao lại</span>
                  </button>
                )}

                {canManualReview && (
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={handleManualReview}
                    className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                  >
                    <ShieldAlert
                      className={`w-3.5 h-3.5 text-amber-700 ${actionLoading === 'manual-review' ? 'animate-spin' : ''}`}
                    />
                    <span>Đánh dấu cần xử lý</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 transition-colors shadow-xs ml-auto"
              >
                Đóng chi tiết
              </button>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
