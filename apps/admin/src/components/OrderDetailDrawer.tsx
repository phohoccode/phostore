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
} from 'lucide-react';
import { AdminOrder, PurchaseUiState, DeliveryUiState } from '@/types/dashboard-view';
import { formatCurrencyVnd, formatDateTimeVi, PAYMENT_STATE_META } from '@/lib/formatters';
import {
  OrderStatusBadge,
  PurchaseStatusBadge,
  DeliveryStatusBadge,
} from './StatusBadge';
import { Portal } from './Portal';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';

interface OrderDetailDrawerProps {
  order: AdminOrder | null;
  isOpen: boolean;
  onClose: () => void;
}

export function OrderDetailDrawer({
  order,
  isOpen,
  onClose,
}: OrderDetailDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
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

  if (!isOpen || !order) return null;

  const handleCopyCode = async () => {
    setCopyError(false);
    try {
      if (!await copy(order.publicCode)) throw new Error('CLIPBOARD_FAILED');
      setCopied(true);

      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);

    }
  };

  const isReconciling = order.status === 'RECONCILING';
  const isFailed = order.status === 'PURCHASE_FAILED' || order.status === 'DELIVERY_FAILED';
  const isRefundPending = order.status === 'REFUND_PENDING';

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
      : order.status === 'PURCHASED' || order.status === 'DELIVERED' || order.status === 'DELIVERING' ? 'CONFIRMED' : 'UNKNOWN');

  const computedDeliveryState: DeliveryUiState =
    order.deliveryState ||
    (order.status === 'DELIVERED'
      ? 'DELIVERED'
      : order.status === 'DELIVERING'
      ? 'DELIVERING'
      : order.status === 'DELIVERY_FAILED'
      ? 'DELIVERY_FAILED'
      : 'NOT_STARTED');

  return (
    <Portal>
      <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true" aria-label="Chi tiết đơn hàng">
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
                    <OrderStatusBadge status={order.status} />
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
            {order.detailLoading && <p role="status">Đang tải chi tiết...</p>}
            {order.detailError && <p role="alert">{order.detailError}</p>}

            {/* RECONCILING Special Attention Banner */}
            {isReconciling && (
              <div className="rounded-2xl p-4 bg-amber-50/80 border border-amber-300 ring-1 ring-amber-200 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                  <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>Đơn hàng cần đối soát</span>
                </div>
                <p className="text-xs text-amber-800/90 leading-relaxed">
                  Kiểm tra kết quả mua trước khi thử lại để tránh bị trừ tiền hai lần.
                </p>
                <div className="p-3 rounded-xl bg-white/80 border border-amber-200 text-xs text-slate-700 space-y-1.5">
                  <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-amber-600" />
                    Hướng dẫn xử lý cho quản trị viên:
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-600">
                    <li>Đăng nhập cổng đối tác SumiStore và kiểm tra giao dịch tương ứng.</li>
                    <li>Kiểm tra trạng thái đơn hàng trên portal SumiStore.</li>
                  </ol>
                </div>
              </div>
            )}

            {/* DELIVERY_FAILED Operational Incident Banner */}
            {order.status === 'DELIVERY_FAILED' && (
              <div className="rounded-2xl p-4 bg-rose-50/90 border border-rose-300 ring-1 ring-rose-200 space-y-2.5">
                <div className="flex items-center gap-2 text-rose-950 font-bold text-sm">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                  <span>Chưa gửi được hàng cho khách</span>
                </div>
                <p className="text-xs text-rose-900 leading-relaxed">
                  Kiểm tra kết quả gửi và khả năng nhận tin của khách. Không mua lại hàng để xử lý lỗi gửi tin.
                </p>
              </div>
            )}

            {/* Error reason note if failed */}
            {(isFailed || isRefundPending) && order.errorReason && (
              <div className="rounded-xl p-3.5 bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  Lý do lỗi / Ghi chú kỹ thuật:
                </div>
                <p className="text-rose-700 font-mono text-[11px] bg-white/60 p-2 rounded border border-rose-100">
                  {order.errorReason}
                </p>
              </div>
            )}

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
                    <span className="text-[10px] text-amber-700 font-semibold bg-amber-50 px-1 rounded border border-amber-200">
                      {order.paymentMode === 'TEST' ? 'Kiểm thử' : order.paymentMode === 'LIVE' ? 'Giao dịch thật' : 'Chưa xác định'}
                    </span>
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
                      {PAYMENT_STATE_META[order.paymentStatus ?? 'UNKNOWN'].label}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Mã yêu cầu SumiStore:</span>
                    <p className="font-mono font-medium text-slate-700 mt-0.5">{order.supplierOrderId || '—'}</p>
                  </div>
                </div>

                {/* Direct link to /payments */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    Xem chi tiết thanh toán:
                  </span>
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
                  <span className="text-slate-400 text-[11px] block mb-1">Giao qua Telegram:</span>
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
                {!order.detailLoading && !order.detailError && !order.timeline?.length && <p className="text-xs text-slate-500">Chưa có sự kiện xử lý</p>}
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
                          <span className="text-[11px] text-slate-400 font-mono">{tl.time}</span>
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
          </div>

          {/* Footer note */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/60 text-center">
            <p className="text-[11px] text-slate-400">
              Kiểm tra trạng thái thanh toán và giao hàng trước khi xử lý đơn.
            </p>
          </div>
        </div>
      </div>
    </div>
  </Portal>
  );
}
