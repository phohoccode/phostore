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
  ShieldCheck,
  Info,
  Lock,
  RefreshCw,
  AlertOctagon,
  Package,
  PackageCheck,
  PackageX,
  Send,
  CheckCheck,
  HelpCircle,
  KeyRound,
  FileText,
  RotateCw,
} from 'lucide-react';
import { FulfillmentUiRow } from '@/types/dashboard-view';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  PURCHASE_STATE_META,
  DELIVERY_STATE_META,
  PAYMENT_STATE_META,
  FULFILLMENT_DECISION_META,
  COMPLIANCE_STATUS_META,
} from '@/lib/formatters';
import {
  PurchaseStatusBadge,
  DeliveryStatusBadge,
  ComplianceBadge,
} from './StatusBadge';
import { Portal } from './Portal';
import { timelineEventLabel, domainReasonLabel } from '@/lib/admin-display';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { friendlyError } from '@/lib/admin-feedback';

interface FulfillmentDetailDrawerProps {
  fulfillment: FulfillmentUiRow | null;
  isOpen: boolean;
  onClose: () => void;
  onFulfillmentUpdated?: (orderId: string) => void;
}

export function FulfillmentDetailDrawer({
  fulfillment,
  isOpen,
  onClose,
  onFulfillmentUpdated,
}: FulfillmentDetailDrawerProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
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

  if (!isOpen || !fulfillment) return null;

  const handleCopyCode = async () => {
    if (await copy(fulfillment.publicCode)) { setCopiedCode(true); setTimeout(() => setCopiedCode(false), 2000); }

  };

  const handleCopyRef = async () => {
    if (fulfillment.supplierRef) {
      if (await copy(fulfillment.supplierRef)) { setCopiedRef(true); setTimeout(() => setCopiedRef(false), 2000); }

    }
  };

  const isReconciling = fulfillment.purchaseState === 'RECONCILING';
  const isPurchaseFailed = fulfillment.purchaseState === 'PURCHASE_FAILED';
  const isDeliveryFailed = fulfillment.deliveryState === 'DELIVERY_FAILED';
  const isDeliveryUncertain = fulfillment.deliveryState === 'DELIVERY_UNCERTAIN';
  const isPolicyBlocked = fulfillment.safeReasonCode === 'POLICY_BLOCKED_STARS_REQUIRED';

  const canRetryDelivery = user?.role === 'OWNER' && !fulfillment.detailLoading && fulfillment.safeReasonCode !== 'DETAIL_UNAVAILABLE' &&
    fulfillment.deliveryState === 'DELIVERY_FAILED' &&
    fulfillment.purchaseState === 'CONFIRMED';
  const canManualReview = user?.role === 'OWNER' && !fulfillment.detailLoading && fulfillment.safeReasonCode !== 'DETAIL_UNAVAILABLE' && fulfillment.mode === 'LIVE' && fulfillment.deliveryState !== 'DELIVERED' &&
    (fulfillment.needsAttention ||
    fulfillment.purchaseState === 'RECONCILING' ||
    fulfillment.purchaseState === 'PURCHASE_FAILED' ||
    fulfillment.deliveryState === 'DELIVERY_FAILED');

  const handleManualReview = async () => {
    if (actionLock.current || !fulfillment || user?.role !== 'OWNER') return;
    actionLock.current = true;
    setActionLoading('manual-review');
    try {
      await dataProvider.manualReviewFulfillment(fulfillment.orderId);
      notifications.success('manualReview');
      await onFulfillmentUpdated?.(fulfillment.orderId);
    } catch (err: unknown) {
      if (!handleAuthError(err)) notifications.error(err, 'manualReview');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  const handleRetryDelivery = async () => {
    if (actionLock.current || !fulfillment || user?.role !== 'OWNER') return;
    actionLock.current = true;
    setActionLoading('retry-delivery');
    try {
      await dataProvider.retryFulfillmentDelivery(fulfillment.orderId);
      notifications.success('retryDelivery');
      await onFulfillmentUpdated?.(fulfillment.orderId);
    } catch (err: unknown) {
      if (!handleAuthError(err)) notifications.error(err, 'retryDelivery');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  const decisionMeta = fulfillment.decisionGuidance
    ? FULFILLMENT_DECISION_META[fulfillment.decisionGuidance]
    : null;

  return (
    <Portal>
      <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true" aria-label="Chi tiết vận hành đơn">
        {/* Backdrop */}
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-xl max-h-[90vh] sm:max-h-full sm:h-full bg-white shadow-2xl flex flex-col border-t border-slate-200 sm:border-t-0 sm:border-l sm:border-slate-200 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col bg-slate-50/60 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">Chi tiết vận hành đơn</h3>
                    <PurchaseStatusBadge status={fulfillment.purchaseState} />
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-700">{fulfillment.publicCode}</span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title="Sao chép mã đơn"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copiedCode && (
                      <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                        Đã sao chép!
                      </span>
                    )}
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 uppercase">
                      {fulfillment.mode === 'TEST' ? 'Kiểm thử' : fulfillment.mode === 'LIVE' ? 'Giao dịch thật' : 'Chưa xác định'}
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1 text-slate-400">
                      <Clock className="w-3 h-3 text-slate-400" />
                      Cập nhật: {formatDateTimeVi(fulfillment.updatedAt)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng chi tiết vận hành"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all hover:scale-105 active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">

            {/* Platform Compliance Callout if Policy Blocked */}
            {isPolicyBlocked && (
              <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200 space-y-2">
                <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                  <AlertOctagon className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Cảnh báo tuân thủ: Bán hàng số trong Telegram Bot</span>
                </div>
                <p className="text-xs text-amber-900/90 leading-relaxed">
                  Đơn hàng thanh toán bằng payOS VietQR trong chat bot đang bị tạm dừng vì quy định Telegram Stars. Worker không gửi lệnh mua sang nhà cung cấp cho đến khi kênh thanh toán được phê duyệt.
                </p>
              </div>
            )}

            {/* Decision Guidance Box for Reconciling / Incident Cases */}
            {decisionMeta && fulfillment.needsAttention && (
              <div
                className={`p-4 rounded-2xl border ring-1 space-y-2.5 ${
                  decisionMeta.warningLevel === 'danger'
                    ? 'bg-rose-50/90 border-rose-300 ring-rose-200'
                    : 'bg-amber-50/90 border-amber-300 ring-amber-200'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs">
                  <ShieldAlert
                    className={`w-4 h-4 shrink-0 ${
                      decisionMeta.warningLevel === 'danger' ? 'text-rose-600' : 'text-amber-700'
                    }`}
                  />
                  <span
                    className={
                      decisionMeta.warningLevel === 'danger' ? 'text-rose-950' : 'text-amber-950'
                    }
                  >
                    Hướng dẫn xử lý vận hành: {decisionMeta.title}
                  </span>
                </div>
                <p
                  className={`text-xs leading-relaxed ${
                    decisionMeta.warningLevel === 'danger' ? 'text-rose-900' : 'text-amber-900'
                  }`}
                >
                  {decisionMeta.instruction}
                </p>
              </div>
            )}

            {/* Primary Order & Fulfillment Card */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-white">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-brand-600" />
                  Thông tin Sản phẩm & Vận hành
                </span>
                <span className="text-xs font-mono font-bold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-lg border border-brand-200">
                    {formatCurrencyVnd(fulfillment.amountVnd, 'Chưa xác định')}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 text-[11px]">Sản phẩm:</span>
                  <p className="font-semibold text-slate-800 line-clamp-2 mt-0.5">
                    {fulfillment.productTitle}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Số lượng & Thanh toán:</span>
                  <p className="font-semibold text-slate-800 mt-0.5">
                    {fulfillment.quantity} gói • {PAYMENT_STATE_META[fulfillment.paymentState as keyof typeof PAYMENT_STATE_META]?.label || 'Chưa xác định thanh toán'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Khách Telegram:</span>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">
                    {fulfillment.customerTg}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Mã yêu cầu SumiStore:</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <code className="font-mono text-xs text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                      {fulfillment.supplierRef || 'Chưa khởi tạo'}
                    </code>
                    {fulfillment.supplierRef && (
                      <button
                        type="button"
                        onClick={handleCopyRef}
                        title="Sao chép mã đối tác"
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    )}
                    {copiedRef && <span className="text-[10px] text-emerald-600">Đã chép</span>}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Trạng thái mua hàng:</span>
                  <div className="mt-1">
                    <PurchaseStatusBadge status={fulfillment.purchaseState} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Trạng thái giao tin bot:</span>
                  <div className="mt-1">
                    <DeliveryStatusBadge status={fulfillment.deliveryState} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Số lần worker thử:</span>
                  <p className="font-medium text-slate-700 mt-0.5">
                    {fulfillment.attempts} lần
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Thời gian giao (ICT):</span>
                  <p className="font-medium text-slate-700 mt-0.5">
                    {fulfillment.deliveredAt ? formatDateTimeVi(fulfillment.deliveredAt) : 'Chưa giao'}
                  </p>
                </div>
              </div>

              {/* Safe Reason Code if failed/reconciling */}
              {fulfillment.safeReasonCode && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <p className="text-[11px] text-slate-700 font-medium">
                    {fulfillment.safeReasonMessage || domainReasonLabel(fulfillment.safeReasonCode)}
                  </p>
                </div>
              )}
            </div>

            {/* Security & Privacy Invariant Banner (Encrypted At Rest) */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center gap-2 text-slate-800 font-bold text-xs">
                <Lock className="w-4 h-4 text-brand-600 shrink-0" />
                <span>Nội dung giao hàng được bảo vệ</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Nội dung giao hàng được mã hóa và không hiển thị tại đây. Kiểm tra kết quả giao trong tiến trình bên dưới.
              </p>
            </div>

            {/* Standard 5-Step Fulfillment Timeline with Branching */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Tiến trình Vận hành Đơn hàng
                </h4>
                <span className="text-[11px] text-slate-400 font-mono">Giờ ICT (UTC+7)</span>
              </div>

              <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {fulfillment.timeline.map((step, idx) => {
                  const isDone = step.status === 'completed';
                  const isFail = step.status === 'failed';
                  const isCurr = step.status === 'current';

                  return (
                    <div key={idx} className="relative flex items-start gap-3">
                      <div
                        className={`absolute -left-5 mt-1 w-2.5 h-2.5 rounded-full ring-4 ring-white shrink-0 ${
                          isDone
                            ? 'bg-emerald-500'
                            : isFail
                            ? 'bg-rose-500'
                            : isCurr
                            ? 'bg-amber-500 animate-pulse'
                            : 'bg-slate-300'
                        }`}
                      />
                      <div className="flex-1 space-y-0.5">
                        <div className="flex items-center justify-between text-xs">
                          <span
                            className={`font-semibold ${
                              isDone
                                ? 'text-slate-800'
                                : isFail
                                ? 'text-rose-700 font-bold'
                                : isCurr
                                ? 'text-amber-800 font-bold'
                                : 'text-slate-400'
                            }`}
                          >
                            {timelineEventLabel(step.step)}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">{step.time}</span>
                        </div>
                        {step.note && (
                          <p
                            className={`text-[11px] p-1.5 rounded-lg border ${
                              isFail
                                ? 'bg-rose-50 text-rose-700 border-rose-200 font-medium'
                                : isCurr
                                ? 'bg-amber-50 text-amber-800 border-amber-200 font-medium'
                                : 'bg-slate-50 text-slate-500 border-slate-100'
                            }`}
                          >
                            {domainReasonLabel(step.note)}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Quick Cross-Screen Links */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 text-[11px]">Xem thêm liên kết:</span>
              <div className="flex items-center gap-3">
                <Link
                  href={`/orders`}
                  onClick={onClose}
                  className="font-medium text-brand-600 hover:text-brand-700 hover:underline inline-flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Trang Đơn hàng
                </Link>
                <Link
                  href={`/payments?search=${fulfillment.publicCode}`}
                  onClick={onClose}
                  className="font-medium text-brand-600 hover:text-brand-700 hover:underline inline-flex items-center gap-1"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Đối soát Thanh toán
                </Link>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/products?search=${encodeURIComponent(fulfillment.productTitle)}`}
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <Package className="w-3.5 h-3.5 text-slate-500" />
                <span>Kiểm tra tồn kho</span>
              </Link>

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

