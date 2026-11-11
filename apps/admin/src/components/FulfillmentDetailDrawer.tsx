'use client';

import React, { useEffect, useState, useRef } from 'react';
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
  FULFILLMENT_DECISION_META,
} from '@/lib/formatters';
import {
  PurchaseStatusBadge,
  DeliveryStatusBadge,
} from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { ModalDialog } from './ModalDialog';
import { OperationalTimeline } from './OperationalTimeline';
import { domainReasonLabel } from '@/lib/admin-display';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import {
  executeFulfillmentAction,
  getFulfillmentActionAvailability,
  type FulfillmentActionKind,
} from '@/lib/fulfillment-actions';

interface FulfillmentDetailDrawerProps {
  fulfillment: FulfillmentUiRow | null;
  isOpen: boolean;
  onClose: () => void;
  onFulfillmentUpdated?: (orderId: string) => void | Promise<void>;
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
  const [actionLoading, setActionLoading] = useState<FulfillmentActionKind | null>(null);
  const [confirmAction, setConfirmAction] = useState<FulfillmentActionKind | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const copy = useAdminClipboard();
  const dataProvider = useAdminDataProvider();
  const { user, handleAuthError } = useAdminAuth();
  const actionLock = useRef(false);
  const notifications = useNotifications();

  useEffect(() => {
    setConfirmAction(null);
    setActionError(null);
  }, [fulfillment?.orderId, isOpen]);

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

  const runAction = async (kind: FulfillmentActionKind) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setActionLoading(kind);
    setActionError(null);
    try {
      const result = await executeFulfillmentAction({
        orderId: fulfillment.orderId,
        action: kind,
        userRole: user?.role,
        subject: fulfillment,
        dataProvider,
        handleAuthError,
        onSuccess: async () => {
          setConfirmAction(null);
          await onFulfillmentUpdated?.(fulfillment.orderId);
        },
        onAfterRefresh: async () => {
          await onFulfillmentUpdated?.(fulfillment.orderId);
        },
        onNotifySuccess: (key) => notifications.success(key),
        onNotifyError: (err, key) => notifications.error(err, key),
      });
      if (!result.ok && result.message) {
        setActionError(result.message);
      }
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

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
    <ModalDialog label="Chi tiết vận hành đơn" onClose={onClose} onEscape={() => {
      if (confirmAction) setConfirmAction(null);
      else onClose();
    }}>
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-xl max-h-[90vh] sm:max-h-full sm:h-full bg-white shadow-2xl flex flex-col border-t border-slate-200 sm:border-t-0 sm:border-l sm:border-slate-200 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col bg-slate-50/60 shrink-0">
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900">Chi tiết vận hành đơn</h3>
                    <PurchaseStatusBadge status={fulfillment.purchaseState} />
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-700">
                      {fulfillment.publicCode || '—'}
                    </span>
                    {fulfillment.publicCode && (
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        title="Sao chép mã đơn"
                        aria-label="Sao chép mã đơn"
                        className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {copiedCode && (
                      <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                        Đã chép!
                      </span>
                    )}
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
                  data-dialog-initial-focus
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all hover:scale-105 active:scale-95"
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
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                      <div className="flex items-center gap-1.5 font-bold text-rose-900">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        <span>Không thể tải chi tiết vận hành</span>
                      </div>
                      <p role="alert">{fulfillment.detailError}</p>
                      {onRetryDetail && (
                        <button
                          type="button"
                          onClick={() => void onRetryDetail(fulfillment.orderId)}
                          className="px-3 py-1 rounded-lg bg-white border border-rose-300 font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          Thử lại
                        </button>
                      )}
                    </div>
                  )}

                  {isPolicyBlocked && (
                    <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200 space-y-2">
                      <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                        <AlertOctagon className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Cảnh báo tuân thủ: Bán hàng số trong Telegram Bot</span>
                      </div>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        Đơn hàng thanh toán bằng payOS VietQR trong chat bot bị giới hạn theo quy định Telegram Stars. Worker không tự gửi lệnh mua ngoài phạm vi cho phép.
                      </p>
                    </div>
                  )}

                  {/* Decision Guidance Box */}
                  {showGuidance && decisionMeta && (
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
                            decisionMeta.warningLevel === 'danger'
                              ? 'text-rose-600'
                              : 'text-amber-700'
                          }`}
                        />
                        <span
                          className={
                            decisionMeta.warningLevel === 'danger'
                              ? 'text-rose-950'
                              : 'text-amber-950'
                          }
                        >
                          {decisionMeta.title}
                        </span>
                      </div>
                      <p
                        className={`text-xs leading-relaxed ${
                          decisionMeta.warningLevel === 'danger'
                            ? 'text-rose-900'
                            : 'text-amber-900'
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
                        {formatCurrencyVnd(fulfillment.amountVnd, '—')}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-slate-400 text-[11px]">Sản phẩm:</span>
                        <p className="font-semibold text-slate-800 line-clamp-2 mt-0.5">
                          {fulfillment.productTitle || '—'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[11px]">Số lượng & Thanh toán:</span>
                        <p className="font-semibold text-slate-800 mt-0.5">
                          {fulfillment.quantity} gói •{' '}
                          {formatOrderPaymentStateLabel(fulfillment.paymentState)}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[11px]">Khách hàng:</span>
                        <p className="font-semibold text-slate-800 mt-0.5">
                          {fulfillment.customerTg || '—'}
                        </p>
                        {fulfillment.customerIdMasked && (
                          <p className="text-[10px] font-mono text-slate-500">
                            ID: {fulfillment.customerIdMasked}
                          </p>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-400 text-[11px]">Mã đối tác (hash):</span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <code className="font-mono text-xs text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                            {fulfillment.supplierRef || '—'}
                          </code>
                          {fulfillment.supplierRef && (
                            <button
                              type="button"
                              onClick={handleCopyRef}
                              title="Sao chép mã đối tác rút gọn"
                              aria-label="Sao chép mã đối tác rút gọn"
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
                        <p className="font-medium text-slate-700 mt-0.5 tabular-nums">
                          Mua: {fulfillment.purchaseAttemptCount ?? 0} · Giao:{' '}
                          {fulfillment.deliveryAttemptCount ?? 0} (Tổng: {fulfillment.attempts})
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[11px]">Thời gian giao (ICT):</span>
                        <p className="font-medium text-slate-700 mt-0.5 tabular-nums">
                          {fulfillment.deliveredAt
                            ? formatDateTimeVi(fulfillment.deliveredAt)
                            : '—'}
                        </p>
                      </div>
                    </div>

                    {fulfillment.safeReasonCode && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                        <p className="text-[11px] text-slate-700 font-medium">
                          {fulfillment.safeReasonMessage ||
                            domainReasonLabel(fulfillment.safeReasonCode)}
                        </p>
                      </div>
                    )}

                    {fulfillment.recoveryNotification && (
                      <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-[11px] text-blue-900 flex items-start gap-2">
                        <Bell className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold">Thông báo khôi phục cho khách:</span>{' '}
                          {fulfillment.recoveryNotification.state} ({fulfillment.recoveryNotification.attempts}{' '}
                          lần thử)
                          {fulfillment.recoveryNotification.sentAt && (
                            <span className="block text-blue-800/80">
                              Đã gửi: {formatDateTimeVi(fulfillment.recoveryNotification.sentAt)}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Security & Privacy Invariant Banner */}
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2">
                    <div className="flex items-center gap-2 text-slate-800 font-bold text-xs">
                      <Lock className="w-4 h-4 text-brand-600 shrink-0" />
                      <span>Nội dung giao hàng được bảo vệ</span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Nội dung tài khoản/mã kích hoạt được mã hóa và không hiển thị tại đây. Kiểm tra kết quả gửi trong tiến trình bên dưới.
                    </p>
                  </div>

                  {/* Fulfillment Timeline */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Tiến trình Vận hành Đơn hàng
                      </h4>
                      <span className="text-[11px] text-slate-400 tabular-nums">Giờ ICT (UTC+7)</span>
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
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 text-[11px]">Xem thêm liên kết:</span>
                    <div className="flex flex-wrap items-center gap-3">
                      {fulfillment.publicCode && (
                        <Link
                          href={`/orders?order=${encodeURIComponent(fulfillment.publicCode)}`}
                          onClick={onClose}
                          className="font-medium text-brand-600 hover:text-brand-700 hover:underline inline-flex items-center gap-1"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Mở Đơn hàng
                        </Link>
                      )}
                      {fulfillment.publicCode && (
                        <Link
                          href={`/payments?search=${encodeURIComponent(fulfillment.publicCode)}&order=${encodeURIComponent(fulfillment.publicCode)}`}
                          onClick={onClose}
                          className="font-medium text-brand-600 hover:text-brand-700 hover:underline inline-flex items-center gap-1"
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
            <div className="p-4 border-t border-slate-100 bg-slate-50/80 space-y-2.5 text-xs shrink-0">
              {user?.role !== 'OWNER' && !fulfillment.detailLoading && (
                <p className="text-[11px] text-slate-500">
                  Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác thử giao lại hoặc chuyển đối soát thủ công.
                </p>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-medium"
                >
                  {actionError}
                </div>
              )}

              {confirmAction && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                  <p className="font-semibold text-amber-950">
                    {confirmAction === 'retry-delivery'
                      ? 'Xác nhận xếp hàng thử giao lại Telegram?'
                      : 'Xác nhận chuyển đơn sang hàng đợi đối soát thủ công?'}
                  </p>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    {confirmAction === 'retry-delivery'
                      ? 'Hệ thống chỉ thử gửi lại tin nhắn giao hàng đã mua từ trước, tuyệt đối không mua lại đơn mới.'
                      : 'Hệ thống sẽ tạm dừng các job đang chờ và mở hồ sơ đối soát để ngăn mua/giao tự động ngoài ý muốn.'}
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={() => setConfirmAction(null)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={() => void runAction(confirmAction)}
                      className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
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
                    href={`/products?search=${encodeURIComponent(fulfillment.productTitle)}`}
                    onClick={onClose}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <Package className="w-3.5 h-3.5 text-slate-500" />
                    <span>Kiểm tra tồn kho</span>
                  </Link>

                  {canRetryDelivery && !confirmAction && (
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={() => setConfirmAction('retry-delivery')}
                      className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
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
    </ModalDialog>
  );
}
