'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  X,
  Clock,
  AlertTriangle,
  Copy,
  ShieldAlert,
  Lock,
  RefreshCw,
  AlertOctagon,
  Package,
  FileText,
  CreditCard,
  Bell,
} from 'lucide-react';
import { FulfillmentUiRow } from '@/types/dashboard-view';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatOrderPaymentStateLabel,
  formatRecoveryNoticeStateLabel,
  FULFILLMENT_DECISION_META,
} from '@/lib/formatters';
import { PurchaseStatusBadge, DeliveryStatusBadge, ChannelBadge } from './StatusBadge';
import { CategoryBadge } from './Badge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { ModalDialog } from './ModalDialog';
import { OperationalTimeline } from './OperationalTimeline';
import {
  domainReasonLabel,
  deliveryChannelLabel,
  deliveryDrawerStatusHeading,
  deliverySecurityDescription,
  deliveryRetryConfirmMessage,
} from '@/lib/admin-display';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth } from '@/lib/auth-context';
import { useFulfillmentActions } from '@/lib/use-fulfillment-actions';
import { getFulfillmentActionAvailability } from '@/lib/fulfillment-actions';

interface FulfillmentDetailDrawerProps {
  fulfillment: FulfillmentUiRow | null;
  isOpen: boolean;
  onClose: () => void;
  onFulfillmentUpdated?: (orderId: string, refreshDetail: boolean) => void | Promise<void>;
  onRetryDetail?: (orderId: string) => void | Promise<void>;
}

export function FulfillmentDetailDrawer({
  fulfillment,
  isOpen,
  onClose,
  onFulfillmentUpdated,
  onRetryDetail,
}: FulfillmentDetailDrawerProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const copy = useAdminClipboard();
  const { user } = useAdminAuth();
  const { actionLoading, confirmAction, setConfirmAction, actionError, runAction } =
    useFulfillmentActions({ fulfillment, isOpen, onUpdated: onFulfillmentUpdated });

  if (!isOpen || !fulfillment) return null;

  const handleCopyCode = async () => {
    if (!fulfillment.publicCode) return;
    if (await copy(fulfillment.publicCode)) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCopyRef = async () => {
    if (fulfillment.supplierRef) {
      if (await copy(fulfillment.supplierRef)) {
        setCopiedRef(true);
        setTimeout(() => setCopiedRef(false), 2000);
      }
    }
  };

  const isPolicyBlocked = fulfillment.safeReasonCode === 'POLICY_BLOCKED_STARS_REQUIRED';
  const { canRetryDelivery, canManualReview } = getFulfillmentActionAvailability(
    fulfillment.detailLoading || fulfillment.detailError ? null : fulfillment,
    user?.role,
  );

  const decisionMeta = fulfillment.decisionGuidance
    ? FULFILLMENT_DECISION_META[fulfillment.decisionGuidance]
    : null;

  const showGuidance =
    Boolean(decisionMeta) &&
    (fulfillment.needsAttention ||
      fulfillment.deliveryState === 'DELIVERY_UNCERTAIN' ||
      fulfillment.purchaseState === 'RECONCILING' ||
      fulfillment.purchaseState === 'PURCHASE_FAILED' ||
      fulfillment.deliveryState === 'DELIVERY_FAILED');

  return (
    <ModalDialog
      label="Chi tiết vận hành đơn"
      onClose={onClose}
      onEscape={() => {
        if (confirmAction) setConfirmAction(null);
        else onClose();
      }}
    >
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-xl max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 shadow-2xl dark:shadow-[-20px_0_50px_rgba(0,0,0,0.85)] flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 dark:ring-1 dark:ring-white/10 rounded-none sm:rounded-none relative overflow-hidden">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
            <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-none mx-auto mb-2.5 sm:hidden shrink-0" />
            <div className="flex items-center justify-between w-full">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Chi tiết vận hành đơn
                  </h3>
                  <PurchaseStatusBadge status={fulfillment.purchaseState} />
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                    {fulfillment.publicCode || '—'}
                  </span>
                  {fulfillment.publicCode && (
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title="Sao chép mã đơn"
                      aria-label="Sao chép mã đơn"
                      className="control-icon-compact text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors justify-center"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {copiedCode && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium animate-fade-in">
                      Đã chép!
                    </span>
                  )}
                  <span>•</span>
                  <span className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                    <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                    Cập nhật: {formatDateTimeVi(fulfillment.updatedAt)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng chi tiết vận hành"
                data-dialog-initial-focus
                className="control-icon text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {fulfillment.detailLoading ? (
              <DrawerDetailLoadingSkeleton type="fulfillment" />
            ) : (
              <>
                {fulfillment.detailError && (
                  <div className="p-3.5 rounded-none bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-300 space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-200">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      <span>Không thể tải chi tiết vận hành</span>
                    </div>
                    <p role="alert">{fulfillment.detailError}</p>
                    {onRetryDetail && (
                      <button
                        type="button"
                        onClick={() => void onRetryDetail(fulfillment.orderId)}
                        className="control-compact px-3 bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/40 transition-colors justify-center"
                      >
                        Thử lại
                      </button>
                    )}
                  </div>
                )}

                {isPolicyBlocked && (
                  <div className="p-4 rounded-none bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 ring-1 ring-amber-200 dark:ring-amber-900/40 space-y-2">
                    <div className="flex items-center gap-2 text-amber-950 dark:text-amber-200 font-bold text-xs">
                      <AlertOctagon className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span>Cảnh báo tuân thủ: Bán hàng số trong Telegram Bot</span>
                    </div>
                    <p className="text-xs text-amber-900/90 dark:text-amber-300 leading-relaxed">
                      Đơn hàng thanh toán bằng payOS VietQR trong chat bot bị giới hạn theo quy định
                      Telegram Stars. Worker không tự gửi lệnh mua ngoài phạm vi cho phép.
                    </p>
                  </div>
                )}

                {/* Decision Guidance Box */}
                {showGuidance && decisionMeta && (
                  <div
                    className={`p-4 rounded-none border ring-1 space-y-2.5 ${
                      decisionMeta.warningLevel === 'danger'
                        ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 ring-rose-200 dark:ring-rose-900/40'
                        : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 ring-amber-200 dark:ring-amber-900/40'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs">
                      <ShieldAlert
                        className={`w-4 h-4 shrink-0 ${
                          decisionMeta.warningLevel === 'danger'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      />
                      <span
                        className={
                          decisionMeta.warningLevel === 'danger'
                            ? 'text-rose-950 dark:text-rose-200'
                            : 'text-amber-950 dark:text-amber-200'
                        }
                      >
                        {decisionMeta.title}
                      </span>
                    </div>
                    <p
                      className={`text-xs leading-relaxed ${
                        decisionMeta.warningLevel === 'danger'
                          ? 'text-rose-900 dark:text-rose-300'
                          : 'text-amber-900 dark:text-amber-300'
                      }`}
                    >
                      {decisionMeta.instruction}
                    </p>
                  </div>
                )}

                {/* Primary Order & Fulfillment Card */}
                <div className="rounded-none border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                      Thông tin Sản phẩm & Vận hành
                    </span>
                    <CategoryBadge
                      label={formatCurrencyVnd(fulfillment.amountVnd, '—')}
                      className="font-mono font-bold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 border-brand-200 dark:border-brand-800"
                      maxWidthClass="max-w-full"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        Sản phẩm:
                      </span>
                      <p className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-2 mt-0.5">
                        {fulfillment.productTitle || '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        Kênh đặt đơn:
                      </span>
                      <div className="mt-1">
                        <ChannelBadge channel={fulfillment.salesChannel} />
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        Số lượng & Thanh toán:
                      </span>
                      <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {fulfillment.quantity} gói •{' '}
                        {formatOrderPaymentStateLabel(fulfillment.paymentState)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        Khách hàng:
                      </span>
                      <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {fulfillment.customerTg || '—'}
                      </p>
                      {fulfillment.customerIdMasked && (
                        <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          ID: {fulfillment.customerIdMasked}
                        </p>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        Mã đối tác (hash):
                      </span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <code className="font-mono text-xs text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-none">
                          {fulfillment.supplierRef || '—'}
                        </code>
                        {fulfillment.supplierRef && (
                          <button
                            type="button"
                            onClick={handleCopyRef}
                            title="Sao chép mã đối tác rút gọn"
                            aria-label="Sao chép mã đối tác rút gọn"
                            className="control-icon-compact text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 justify-center"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
                        {copiedRef && (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                            Đã chép
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        Trạng thái mua hàng:
                      </span>
                      <div className="mt-1">
                        <PurchaseStatusBadge status={fulfillment.purchaseState} />
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        {deliveryDrawerStatusHeading(fulfillment.deliveryChannel)}
                      </span>
                      <div className="mt-1">
                        <DeliveryStatusBadge
                          status={fulfillment.deliveryState}
                          channel={fulfillment.deliveryChannel}
                          readyToDownload={fulfillment.readyToDownload}
                        />
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                        Kênh giao:{' '}
                        <strong className="text-slate-700 dark:text-slate-300">
                          {deliveryChannelLabel(fulfillment.deliveryChannel)}
                        </strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        Số lần worker thử:
                      </span>
                      <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
                        Mua: {fulfillment.purchaseAttemptCount ?? 0} · Giao:{' '}
                        {fulfillment.deliveryAttemptCount ?? 0} (Tổng: {fulfillment.attempts})
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                        Thời gian giao (ICT):
                      </span>
                      <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
                        {fulfillment.deliveredAt ? formatDateTimeVi(fulfillment.deliveredAt) : '—'}
                      </p>
                    </div>
                  </div>

                  {fulfillment.safeReasonCode && (
                    <div className="p-3 rounded-none bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                      <p className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                        {fulfillment.safeReasonMessage ||
                          domainReasonLabel(fulfillment.safeReasonCode)}
                      </p>
                    </div>
                  )}

                  {fulfillment.recoveryNotification && (
                    <div className="p-3 rounded-none bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-[11px] text-blue-900 dark:text-blue-200 flex items-start gap-2">
                      <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Thông báo khôi phục cho khách:</span>{' '}
                        {formatRecoveryNoticeStateLabel(fulfillment.recoveryNotification.state)} (
                        {fulfillment.recoveryNotification.attempts} lần thử)
                        {fulfillment.recoveryNotification.sentAt && (
                          <span className="block text-blue-800/80 dark:text-blue-300/80">
                            Đã gửi: {formatDateTimeVi(fulfillment.recoveryNotification.sentAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Security & Privacy Invariant Banner */}
                <div className="p-4 rounded-none border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 space-y-2">
                  <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-bold text-xs">
                    <Lock className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                    <span>Nội dung giao hàng được bảo vệ</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {deliverySecurityDescription(fulfillment.deliveryChannel)}
                  </p>
                </div>

                {/* Fulfillment Timeline */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                      Tiến trình Vận hành Đơn hàng
                    </h4>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                      Giờ ICT (UTC+7)
                    </span>
                  </div>

                  <OperationalTimeline
                    items={fulfillment.timeline.map((step) => ({
                      id: step.id,
                      label: step.step,
                      time: step.time,
                      status: step.status,
                      note: step.note,
                      referenceHash: step.referenceHash,
                    }))}
                    emptyMessage="Chưa có sự kiện vận hành nào được ghi nhận."
                  />
                </div>

                {/* Quick Cross-Screen Links */}
                <div className="p-3.5 rounded-none bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                    Xem thêm liên kết:
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {fulfillment.publicCode && (
                      <Link
                        href={`/admin/orders?order=${encodeURIComponent(fulfillment.publicCode)}`}
                        onClick={onClose}
                        className="font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 hover:underline inline-flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Mở Đơn hàng
                      </Link>
                    )}
                    {fulfillment.publicCode && (
                      <Link
                        href={`/admin/payments?search=${encodeURIComponent(fulfillment.publicCode)}&order=${encodeURIComponent(fulfillment.publicCode)}`}
                        onClick={onClose}
                        className="font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 hover:underline inline-flex items-center gap-1"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        Đối soát Thanh toán
                      </Link>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 space-y-2.5 text-xs shrink-0">
            {user?.role !== 'OWNER' && !fulfillment.detailLoading && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác thử giao lại hoặc chuyển
                đối soát thủ công.
              </p>
            )}

            {actionError && (
              <div
                role="alert"
                className="p-2.5 rounded-none bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300 text-[11px] font-medium"
              >
                {actionError}
              </div>
            )}

            {confirmAction && (
              <div className="p-3 rounded-none bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-2">
                <p className="font-semibold text-amber-950 dark:text-amber-200">
                  {confirmAction === 'retry-delivery'
                    ? deliveryRetryConfirmMessage(fulfillment.deliveryChannel).title
                    : 'Xác nhận chuyển đơn sang hàng đợi đối soát thủ công?'}
                </p>
                <p className="text-[11px] text-amber-900 dark:text-amber-300 leading-relaxed">
                  {confirmAction === 'retry-delivery'
                    ? deliveryRetryConfirmMessage(fulfillment.deliveryChannel).instruction
                    : 'Hệ thống sẽ tạm dừng các job đang chờ và mở hồ sơ đối soát để ngăn mua/giao tự động ngoài ý muốn.'}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={() => setConfirmAction(null)}
                    className="control px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors justify-center"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={() => void runAction(confirmAction)}
                    className="control px-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                  >
                    {actionLoading === confirmAction && (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Xác nhận thực hiện</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/admin/products?search=${encodeURIComponent(fulfillment.productTitle)}`}
                  onClick={onClose}
                  className="control px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  <Package className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Kiểm tra tồn kho</span>
                </Link>

                {canRetryDelivery && !confirmAction && (
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={() => setConfirmAction('retry-delivery')}
                    className="control px-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${actionLoading === 'retry-delivery' ? 'animate-spin' : ''}`}
                    />
                    <span>Thử giao lại</span>
                  </button>
                )}

                {canManualReview && !confirmAction && (
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={() => setConfirmAction('manual-review')}
                    className="control px-3 border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-300 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                  >
                    <ShieldAlert
                      className={`w-3.5 h-3.5 text-amber-700 dark:text-amber-400 ${actionLoading === 'manual-review' ? 'animate-spin' : ''}`}
                    />
                    <span>Đánh dấu cần xử lý</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
