'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  X,
  Clock,
  ShoppingBag,
  CreditCard,
  Truck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  FileCheck2,
  FileText,
  CornerDownRight,
  ShieldCheck,
  Ban,
  ArrowRight,
} from 'lucide-react';
import type { AdminOrderResolutionDto, AdminOrderDetail } from '@sumistore/contracts';
import {
  OrderStatusBadge,
  ResolutionStatusBadge,
  OverdueBadge,
  RefundStatusBadge,
  StatusBadge,
  inferBadgeToneFromClasses,
} from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { ModalDialog } from './ModalDialog';
import { OperationalTimeline } from './OperationalTimeline';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { friendlyError } from '@/lib/admin-feedback';
import {
  executeFulfillmentAction,
  getFulfillmentActionAvailability,
} from '@/lib/fulfillment-actions';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatRecoveryNoticeEventLabel,
  formatRecoveryNoticeStateLabel,
  formatShortDateTimeVi,
  getOrderFulfillmentStageMeta,
  getOrderPaymentStageMeta,
  getOrderPurchaseStageMeta,
} from '@/lib/formatters';

interface OrderResolutionDrawerProps {
  orderId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onResolutionUpdated?: (orderId: string) => void;
}

export function OrderResolutionDrawer({
  orderId,
  isOpen,
  onClose,
  onResolutionUpdated,
}: OrderResolutionDrawerProps) {
  const { user, handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();
  const copy = useAdminClipboard();

  const [resolution, setResolution] = useState<AdminOrderResolutionDto | null>(null);
  const [orderDetail, setOrderDetail] = useState<AdminOrderDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const actionLock = useRef(false);

  // Evidence Form for PENDING_CONFIRMATION
  const [showEvidenceForm, setShowEvidenceForm] = useState(false);
  const [evidenceReference, setEvidenceReference] = useState('');
  const [evidenceHash, setEvidenceHash] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualTransferredAt, setManualTransferredAt] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const [showReconcileForm, setShowReconcileForm] = useState(false);
  const [reconcileReason, setReconcileReason] = useState('');
  const [reconcileReference, setReconcileReference] = useState('');
  const [reconcileHash, setReconcileHash] = useState('');
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  // Rejection modal
  const [showRejectConfirm, setShowRejectConfirm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // Verification modal
  const [showVerifyConfirm, setShowVerifyConfirm] = useState(false);

  // Inline confirm for quick retry-delivery & footer error feedback
  const [confirmRetryDelivery, setConfirmRetryDelivery] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchDetail = useCallback(
    async (signal?: AbortSignal) => {
      if (!orderId) return;
      setIsLoading(true);
      setError(null);
      setActionError(null);
      try {
        const [resData, ordData] = await Promise.allSettled([
          dataProvider.getOrderResolution(orderId, { signal }),
          dataProvider.getOrder(orderId, { signal }),
        ]);

        if (signal?.aborted) return;

        if (resData.status === 'fulfilled') {
          setResolution(resData.value);
        } else {
          if (handleAuthError(resData.reason)) return;
          setError(friendlyError(resData.reason));
        }

        if (ordData.status === 'fulfilled') {
          setOrderDetail(ordData.value);
        }
      } catch (err: unknown) {
        if (signal?.aborted) return;
        if (handleAuthError(err)) return;
        setError(friendlyError(err));
      } finally {
        setIsLoading(false);
      }
    },
    [orderId, dataProvider, handleAuthError],
  );

  useEffect(() => {
    if (isOpen && orderId) {
      const controller = new AbortController();
      fetchDetail(controller.signal);
      setShowEvidenceForm(false);
      setShowRejectConfirm(false);
      setRejectReason('');
      setShowVerifyConfirm(false);
      setConfirmRetryDelivery(false);
      setActionError(null);
      setEvidenceReference('');
      setEvidenceHash('');
      setManualAmount(''); setManualTransferredAt(''); setManualReason(''); setManualConfirmed(false);
      setShowReconcileForm(false); setReconcileReason(''); setReconcileReference(''); setReconcileHash('');
      setEvidenceError(null);
      return () => controller.abort();
    } else {
      setResolution(null);
      setOrderDetail(null);
      setError(null);
    }
  }, [isOpen, orderId, fetchDetail]);

  if (!isOpen || !orderId) return null;

  const handleCopyCode = async () => {
    if (!resolution?.publicCode) return;
    try {
      if (await copy(resolution.publicCode)) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Ignored
    }
  };

  const isOwner = user?.role === 'OWNER';

  const handleReconcile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (actionLock.current || !isOwner || !resolution || resolution.revision == null) return;
    actionLock.current = true; setActionLoading('reconcile'); setActionError(null);
    try {
      const updated = await dataProvider.updateOrderResolution(resolution.orderId, 'RECONCILE', { revision: resolution.revision, reason: reconcileReason.trim(), reference: reconcileReference.trim(), hash: reconcileHash.trim().toLowerCase() });
      setResolution(updated); setShowReconcileForm(false); onResolutionUpdated?.(resolution.orderId);
    } catch (err) {
      if (!handleAuthError(err)) setActionError(friendlyError(err));
    } finally { actionLock.current = false; setActionLoading(null); }
  };

  // 1. Action: Review (Move to REVIEW)
  const handleReview = async () => {
    if (actionLock.current || !resolution || !isOwner || resolution.revision == null) return;
    actionLock.current = true;
    setActionLoading('review');
    try {
      const updated = await dataProvider.updateOrderResolution(resolution.orderId, 'REVIEW', {
        revision: resolution.revision,
      });
      setResolution(updated);
      notifications.success('resolutionReview');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      if (!handleAuthError(err)) {
        notifications.error(err, 'resolutionReview');
        // Refresh detail on 409 conflict
        await fetchDetail();
      }
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  // 2. Action: Reject (Move to REJECTED)
  const handleReject = async () => {
    if (actionLock.current || !resolution || !isOwner || resolution.revision == null) return;
    actionLock.current = true;
    setActionLoading('reject');
    try {
      const updated = await dataProvider.updateOrderResolution(resolution.orderId, 'REJECTED', {
        revision: resolution.revision,
        reason: rejectReason.trim(),
      });
      setResolution(updated);
      setShowRejectConfirm(false);
      notifications.success('resolutionRejected');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      if (!handleAuthError(err)) {
        notifications.error(err, 'resolutionRejected');
        await fetchDetail();
      }
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  // 3. Action: Record pending evidence (Move to PENDING_CONFIRMATION)
  const handleRecordEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    setEvidenceError(null);

    const ref = evidenceReference.trim();
    const hash = evidenceHash.trim();

    if (!ref) {
      setEvidenceError('Vui lòng nhập mã tham chiếu giao dịch.');
      return;
    }
    if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
      setEvidenceError('Mã băm chứng từ phải là chuỗi SHA-256 gồm đúng 64 ký tự hex (0-9, a-f).');
      return;
    }

    if (!manualReason.trim() || !manualTransferredAt || !manualConfirmed || Number(manualAmount) !== resolution?.refundRequest?.amountVnd) {
      setEvidenceError('Cần nhập đúng số tiền, thời điểm, ghi chú và xác nhận đã chuyển tiền.'); return;
    }
    if (actionLock.current || !resolution || !isOwner || resolution.revision == null) return;
    actionLock.current = true;
    setActionLoading('record-pending');

    try {
      const updated = await dataProvider.updateOrderResolution(
        resolution.orderId,
        'RECORD_MANUAL_REFUND',
        {
          revision: resolution.revision,
          reference: ref,
          hash: hash.toLowerCase(),
          amountVnd: Number(manualAmount), method: 'BANK_TRANSFER', transferredAt: new Date(manualTransferredAt).toISOString(), reason: manualReason.trim(), confirmedTransferred: manualConfirmed,
        },
      );
      setResolution(updated);
      setShowEvidenceForm(false);
      notifications.success('resolutionPendingConfirmation');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      if (!handleAuthError(err)) {
        notifications.error(err, 'resolutionPendingConfirmation');
        await fetchDetail();
      }
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  // 4. Action: Verify refund (Move to REFUNDED)
  const handleVerifyRefund = async () => {
    if (actionLock.current || !resolution || !isOwner || resolution.revision == null) return;
    actionLock.current = true;
    setActionLoading('verify-refund');

    try {
      const updated = await dataProvider.updateOrderResolution(resolution.orderId, 'REFUNDED', {
        revision: resolution.revision,
      });
      setResolution(updated);
      setShowVerifyConfirm(false);
      notifications.success('resolutionRefunded');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      if (!handleAuthError(err)) {
        notifications.error(err, 'resolutionRefunded');
        await fetchDetail();
      }
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  const fulfillmentAvailability = getFulfillmentActionAvailability(resolution, user?.role);

  // 5. Action: Retry delivery (via shared canonical fulfillment action + policy)
  const handleRetryDelivery = async () => {
    if (actionLock.current || !resolution || !fulfillmentAvailability.canRetryDelivery) return;
    actionLock.current = true;
    setActionLoading('retry-delivery');
    setActionError(null);

    try {
      const result = await executeFulfillmentAction({
        orderId: resolution.orderId,
        action: 'retry-delivery',
        userRole: user?.role,
        subject: resolution,
        dataProvider,
        handleAuthError,
        onSuccess: async () => {
          setConfirmRetryDelivery(false);
          await fetchDetail();
          onResolutionUpdated?.(resolution.orderId);
        },
        onAfterRefresh: async () => {
          setConfirmRetryDelivery(false);
          await fetchDetail();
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

  const productTitle =
    orderDetail?.productTitle ?? resolution?.productTitle ?? 'Sản phẩm chưa xác định';
  const quantity = orderDetail?.quantity ?? resolution?.quantity ?? null;
  const verifiedCapturedAmount = resolution?.capturedAmountVnd ?? null;
  const paymentStage = resolution ? getOrderPaymentStageMeta(resolution.paymentState) : null;
  const purchaseStage = resolution ? getOrderPurchaseStageMeta(resolution.purchaseState) : null;
  const fulfillmentStage = resolution
    ? getOrderFulfillmentStageMeta(resolution.fulfillmentState)
    : null;
  const paymentsHref = resolution
    ? `/payments?order=${encodeURIComponent(resolution.publicCode)}&search=${encodeURIComponent(resolution.publicCode)}`
    : '/payments';
  const fulfillmentHref = resolution
    ? `/fulfillment?order=${encodeURIComponent(resolution.publicCode)}&orderId=${encodeURIComponent(resolution.orderId)}`
    : '/fulfillment';

  const orderStages =
    resolution && paymentStage && purchaseStage && fulfillmentStage
      ? [
          {
            step: '1. Thanh toán (payOS)',
            meta: paymentStage,
            detail:
              verifiedCapturedAmount != null
                ? `Đã xác minh thực thu: ${formatCurrencyVnd(verifiedCapturedAmount)}`
                : paymentStage.description,
          },
          {
            step: '2. Mua hàng nguồn (SumiStore)',
            meta: purchaseStage,
            detail: resolution.supplierEvidenceRedacted
              ? `Đã thử ${resolution.supplierEvidenceRedacted.attemptCount} lần · ${purchaseStage.description}`
              : resolution.paymentState !== 'PAID' && resolution.purchaseState === 'NOT_QUEUED'
                ? 'Chỉ xếp hàng mua từ kho nguồn sau khi thanh toán được xác nhận thành công.'
                : purchaseStage.description,
          },
          {
            step: '3. Giao qua Telegram',
            meta: fulfillmentStage,
            detail: fulfillmentStage.description,
          },
        ]
      : [];

  return (
    <ModalDialog
      label="Xử lý đơn hàng & hoàn tiền"
      onClose={onClose}
      onEscape={() => {
        if (showReconcileForm) setShowReconcileForm(false);
        else if (showEvidenceForm) setShowEvidenceForm(false);
        else if (showRejectConfirm) setShowRejectConfirm(false);
        else if (showVerifyConfirm) setShowVerifyConfirm(false);
        else if (confirmRetryDelivery) setConfirmRetryDelivery(false);
        else onClose();
      }}
    >
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-lg max-h-[92vh] sm:max-h-full sm:h-full bg-white shadow-2xl flex flex-col border-t border-slate-200 sm:border-t-0 sm:border-l sm:border-slate-200 rounded-t-2xl sm:rounded-none relative overflow-hidden">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col bg-slate-50/70 shrink-0">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
            <div className="flex items-center justify-between w-full">
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900">Xử lý đơn & Hoàn tiền</h3>
                  {resolution ? (
                    <>
                      {resolution.resolutionState === 'NONE' &&
                      resolution.paymentState !== 'PAID' ? (
                        orderDetail ? (
                          <OrderStatusBadge status={orderDetail.orderState} />
                        ) : paymentStage ? (
                          <span
                            title={paymentStage.description}
                            className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${paymentStage.badgeClass}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${paymentStage.dotClass}`}
                              aria-hidden="true"
                            />
                            <span>{paymentStage.label}</span>
                          </span>
                        ) : null
                      ) : (
                        <ResolutionStatusBadge status={resolution.resolutionState} />
                      )}
                      {resolution.slaOverdue && <OverdueBadge />}
                    </>
                  ) : isLoading ? (
                    <div className="h-5 w-24 bg-slate-200 rounded-full animate-pulse" />
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5 mt-1 text-xs text-slate-500 flex-wrap">
                  <span className="font-mono font-bold text-slate-800">
                    {resolution?.publicCode ||
                      (isLoading ? 'Đang tải mã đơn...' : 'Chưa có thông tin')}
                  </span>
                  {resolution && (
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title="Sao chép mã đơn"
                      className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {copied && (
                    <span className="text-[10px] text-emerald-600 font-semibold animate-fade-in">
                      Đã chép!
                    </span>
                  )}
                  {resolution?.revision != null && (
                    <span className="text-[11px] tabular-nums text-slate-400">
                      • Phiên bản: #{resolution.revision}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => fetchDetail()}
                  disabled={isLoading}
                  title="Tải lại chi tiết"
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng chi tiết"
                  data-dialog-initial-focus
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {isLoading && !resolution && <DrawerDetailLoadingSkeleton type="resolution" />}

            {error && (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span>Không thể tải thông tin xử lý đơn</span>
                </div>
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => fetchDetail()}
                  className="px-3 py-1 bg-white border border-rose-300 rounded-lg font-semibold text-rose-700 hover:bg-rose-50"
                >
                  Thử lại
                </button>
              </div>
            )}

            {resolution && (
              <>
                {/* SLA Overdue Notice */}
                {resolution.slaOverdue && (
                  <div className="p-3.5 rounded-2xl bg-rose-50/90 border border-rose-300 ring-1 ring-rose-200 text-xs text-rose-900 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>Mục tiêu xử lý 24 giờ đã quá hạn</span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">
                      Đơn hàng đã thanh toán nhưng chưa hoàn tất giao hàng sau 24 giờ.
                      {resolution.slaDueAt && (
                        <span className="block text-[11px] font-mono text-slate-500 mt-0.5">
                          Hạn xem xét: {formatDateTimeVi(resolution.slaDueAt)}
                        </span>
                      )}
                    </p>
                  </div>
                )}

                {/* Summary Card */}
                <div className="rounded-2xl border border-slate-200 p-4 bg-white space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <ShoppingBag className="w-4 h-4 text-slate-500" />
                    Thông tin đơn hàng
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between items-start gap-3 pb-2 border-b border-slate-100">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 text-sm">{productTitle}</div>
                        <div className="text-slate-400 text-[11px] mt-0.5">
                          Số lượng: {quantity ?? 'Chưa xác minh'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[11px] text-slate-400 block">Giá trị đơn:</span>
                        <span className="font-bold text-base text-slate-900 tabular-nums">
                          {formatCurrencyVnd(resolution.amountVnd, 'Chưa xác định')}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-[11px] pt-1">
                      <div>
                        <span className="text-slate-400">Thực thu đã xác minh:</span>
                        <p
                          className={`font-semibold mt-0.5 tabular-nums ${
                            verifiedCapturedAmount != null ? 'text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          {verifiedCapturedAmount != null
                            ? formatCurrencyVnd(verifiedCapturedAmount)
                            : resolution.paymentState === 'PAID'
                              ? 'Chưa xác minh'
                              : 'Chưa ghi nhận thu tiền'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Tiền tệ:</span>
                        <p className="font-medium text-slate-800 mt-0.5">
                          {resolution.capturedCurrency || resolution.currency}
                        </p>
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-400">Thời điểm cập nhật:</span>
                        <p className="font-medium text-slate-800 mt-0.5">
                          {formatDateTimeVi(resolution.lastUpdatedAt)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Tiến trình 3 khâu xử lý đơn: Thanh toán / Mua nguồn / Giao hàng */}
                <div className="rounded-2xl border border-slate-200 p-4 bg-white space-y-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-brand-600" />
                      Tiến trình 3 khâu xử lý đơn
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      Theo dõi tách biệt từng bước (thanh toán · mua nguồn · giao hàng) để biết đúng
                      khâu cần đối soát, giao lại hay hoàn tiền.
                    </p>
                  </div>

                  {resolution.paymentState !== 'PAID' && paymentStage && (
                    <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                      <span className="leading-relaxed">
                        Giao dịch chưa xác nhận thu tiền (<strong>{paymentStage.label}</strong>).
                        Hoàn tiền chỉ khả dụng sau khi đơn ghi nhận đã thanh toán.
                      </span>
                      <Link
                        href={paymentsHref}
                        onClick={onClose}
                        className="font-semibold text-brand-700 hover:text-brand-800 inline-flex items-center gap-1 hover:underline shrink-0"
                      >
                        <span>Kiểm tra thanh toán</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  )}

                  <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200/90 bg-slate-50/60 overflow-hidden">
                    {orderStages.map((stage) => (
                      <div
                        key={stage.step}
                        className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <span className="text-xs font-semibold text-slate-800 block">
                            {stage.step}
                          </span>
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            {stage.detail}
                          </p>
                        </div>
                        <StatusBadge
                          tone={inferBadgeToneFromClasses(stage.meta.badgeClass)}
                          dot
                          title={stage.meta.description}
                          className="self-start sm:self-center"
                        >
                          {stage.meta.label}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Yêu cầu hoàn tiền (Refund Request) */}
                {resolution.refundRequest && (
                  <div className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4 space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-purple-100">
                      <h4 className="text-xs font-bold text-purple-900 uppercase tracking-wider flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-purple-600" />
                        Yêu cầu hoàn tiền từ khách
                      </h4>
                      <RefundStatusBadge status={resolution.refundRequest.status} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-purple-700/70 text-[11px]">Số tiền xem xét:</span>
                        <p className="font-bold text-slate-900 text-sm mt-0.5">
                          {formatCurrencyVnd(resolution.refundRequest.amountVnd)}
                        </p>
                      </div>
                      <div>
                        <span className="text-purple-700/70 text-[11px]">Thời điểm yêu cầu:</span>
                        <p className="font-medium text-slate-800 mt-0.5 text-[11px]">
                          {formatDateTimeVi(resolution.refundRequest.createdAt)}
                        </p>
                      </div>
                    </div>

                    {resolution.recoveryNotice && (
                      <div className="text-[11px] p-2 rounded-lg bg-white/80 border border-purple-200/80 text-purple-900">
                        <span className="font-semibold">Thông báo gần nhất:</span>{' '}
                        {formatRecoveryNoticeEventLabel(resolution.recoveryNotice.event)} (
                        {formatRecoveryNoticeStateLabel(resolution.recoveryNotice.state)}) •{' '}
                        {formatShortDateTimeVi(resolution.recoveryNotice.updatedAt)}
                      </div>
                    )}
                  </div>
                )}

                {/* Form Ghi nhận chứng từ hoàn tiền (PENDING_CONFIRMATION) */}
                {resolution.nextStep === 'RECONCILE_SUPPLIER' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="status">
                    Cần đối soát nguồn: kiểm tra lịch sử mua và bằng chứng giao trong Vận hành đơn; liên hệ nhà cung cấp để xác nhận giao dịch, tiền đã trừ và quyền sở hữu hàng. Chưa có API tra cứu nguồn được xác minh. Ghi nhận bằng chứng bên dưới sẽ lưu lịch sử, chưa mở khóa hoàn tiền.
                  </div>
                )}
                {resolution.nextStep === 'WAIT_PROVIDER_VERIFICATION' && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="status">Chứng từ đã được lưu. Chưa cấu hình kênh xác minh độc lập từ ngân hàng; yêu cầu tiếp tục chờ xác minh.</p>
                )}
                {showReconcileForm && (
                  <form onSubmit={handleReconcile} className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <h4 className="text-xs font-bold">Ghi nhận đối soát nguồn</h4>
                    <label className="block text-xs">Kết quả/việc cần xử lý tiếp *<textarea required minLength={3} maxLength={500} value={reconcileReason} onChange={(e) => setReconcileReason(e.target.value)} className="block w-full border rounded-xl p-2" /></label>
                    <label className="block text-xs">Mã hồ sơ/chứng từ đã che thông tin nhạy cảm *<input required maxLength={160} value={reconcileReference} onChange={(e) => setReconcileReference(e.target.value)} className="block w-full border rounded-xl p-2" /></label>
                    <label className="block text-xs">SHA-256 chứng từ *<input required pattern="[a-fA-F0-9]{64}" value={reconcileHash} onChange={(e) => setReconcileHash(e.target.value)} className="block w-full border rounded-xl p-2" /></label>
                    <button type="submit" disabled={actionLoading !== null} className="px-3 py-2 rounded-xl bg-brand-600 text-white text-xs disabled:opacity-50">{actionLoading === 'reconcile' ? 'Đang lưu…' : 'Lưu ghi nhận đối soát'}</button>
                  </form>
                )}
                {showEvidenceForm && (
                  <form
                    onSubmit={handleRecordEvidence}
                    className="rounded-2xl border-2 border-brand-500 bg-brand-50/30 p-4 space-y-3 animate-fade-in"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-brand-100">
                      <h4 className="text-xs font-bold text-brand-900 uppercase tracking-wider flex items-center gap-1.5">
                        <CreditCard className="w-4 h-4 text-brand-600" />
                        Ghi nhận chứng từ hoàn tiền
                      </h4>
                      <button
                        type="button"
                        onClick={() => setShowEvidenceForm(false)}
                        className="p-1 rounded text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="text-xs text-slate-600 leading-relaxed bg-white p-2.5 rounded-xl border border-slate-200">
                      <p className="font-semibold text-slate-800">Lưu ý kiểm soát hoàn tiền:</p>
                      <p className="mt-0.5 text-[11px]">
                        Ghi nhận mã tham chiếu và mã băm SHA-256 sẽ chuyển yêu cầu sang trạng thái{' '}
                        <strong>Đang chờ xác nhận</strong>. Thao tác này KHÔNG đồng nghĩa tiền đã
                        hoàn tất xác minh từ ngân hàng.
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Số tiền hoàn (read-only từ hệ thống):
                      </label>
                      <input
                        type="text"
                        disabled
                        value={formatCurrencyVnd(resolution.refundRequest?.amountVnd ?? verifiedCapturedAmount, 'Chưa xác minh')}
                        className="w-full px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-not-allowed"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Số tiền đã chuyển (VND): *</label>
                      <input type="number" min="1" value={manualAmount} onChange={(e) => setManualAmount(e.target.value)} className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Thời điểm chuyển khoản: *</label>
                      <input type="datetime-local" value={manualTransferredAt} onChange={(e) => setManualTransferredAt(e.target.value)} className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Ghi chú/chứng cứ đối soát: *</label>
                      <textarea value={manualReason} onChange={(e) => setManualReason(e.target.value)} maxLength={500} className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs" rows={2} />
                    </div>
                    <label className="flex items-start gap-2 text-[11px] text-slate-700"><input type="checkbox" checked={manualConfirmed} onChange={(e) => setManualConfirmed(e.target.checked)} /> Tôi xác nhận tiền đã chuyển thật và thông tin trên khớp chứng từ ngân hàng.</label>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Mã tham chiếu ngân hàng (Reference): *
                      </label>
                      <input
                        type="text"
                        required
                        value={evidenceReference}
                        onChange={(e) => setEvidenceReference(e.target.value)}
                        placeholder="Ví dụ: FT24110712345678"
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Mã băm chứng từ SHA-256 (64 ký tự hex): *
                      </label>
                      <input
                        type="text"
                        required
                        value={evidenceHash}
                        onChange={(e) => setEvidenceHash(e.target.value)}
                        placeholder="Chuỗi 64 ký tự hex (0-9, a-f)"
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono text-xs text-slate-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
                      />
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        Độ dài hiện tại: {evidenceHash.trim().length} / 64 ký tự
                      </span>
                    </div>

                    {evidenceError && (
                      <p role="alert" className="text-xs text-rose-600 font-medium">{evidenceError}</p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-brand-100">
                      <button
                        type="button"
                        onClick={() => setShowEvidenceForm(false)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={actionLoading !== null}
                        className="px-4 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        {actionLoading === 'record-pending' && (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Lưu chứng từ (Chờ xác nhận)</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Modal xác nhận từ chối */}
                {showRejectConfirm && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-3 animate-fade-in">
                    <div className="flex items-center gap-1.5 font-bold text-xs text-rose-900">
                      <Ban className="w-4 h-4 text-rose-600" />
                      <span>Xác nhận từ chối yêu cầu hoàn tiền?</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      Yêu cầu hoàn tiền sẽ bị từ chối và thông báo đến khách hàng. Thao tác này
                      cần được xem xét kỹ; yêu cầu hiện tại không thể mở lại qua thao tác này.
                    </p>
                    <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} maxLength={500} placeholder="Lý do cụ thể (bắt buộc)" className="w-full px-3 py-2 rounded-xl border border-rose-200 text-xs" />
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowRejectConfirm(false)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading !== null || rejectReason.trim().length < 3}
                        onClick={handleReject}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1"
                      >
                        {actionLoading === 'reject' && (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Xác nhận từ chối</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Modal xác nhận xác minh hoàn tiền (REFUNDED) */}
                {showVerifyConfirm && (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3 animate-fade-in">
                    <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-900">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Xác minh hoàn tiền qua cổng ngân hàng?</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      Hệ thống sẽ gọi kênh xác minh ngân hàng độc lập để kiểm tra mã chứng từ. Chỉ
                      khi kênh tin cậy xác nhận thành công, trạng thái mới chuyển sang{' '}
                      <strong>Đã hoàn tiền</strong>.
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowVerifyConfirm(false)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading !== null}
                        onClick={handleVerifyRefund}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1"
                      >
                        {actionLoading === 'verify-refund' && (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Xác minh ngay</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Timeline Events */}
                <div className="rounded-2xl border border-slate-200 p-4 bg-white space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-slate-500" />
                    Lịch sử xử lý yêu cầu
                  </h4>
                  <OperationalTimeline
                    items={resolution.timeline.map((event, idx) => ({
                      id: `${event.action}-${event.createdAt}-${idx}`,
                      label:
                        event.action === 'REQUESTED'
                          ? 'Khách gửi yêu cầu hoàn tiền'
                          : event.action === 'RECONCILE'
                            ? 'Ghi nhận đối soát nguồn'
                          : event.action === 'RECORD_MANUAL_REFUND'
                            ? 'Lưu chứng từ chuyển khoản (chờ xác minh)'
                          : event.action === 'REVIEW'
                            ? 'Admin tiếp nhận xem xét'
                            : event.action === 'PENDING_CONFIRMATION'
                              ? 'Ghi nhận chứng từ (Chờ xác nhận)'
                              : event.action === 'REFUNDED'
                                ? 'Đã xác minh và hoàn tất hoàn tiền'
                                : event.action === 'REJECTED'
                                  ? 'Từ chối yêu cầu hoàn tiền'
                                  : 'Cập nhật xử lý',
                      time: event.createdAt,
                      status:
                        event.action === 'REFUNDED'
                          ? 'completed'
                          : event.action === 'REJECTED'
                            ? 'failed'
                            : idx === resolution.timeline.length - 1
                              ? 'current'
                              : 'completed',
                      actor: event.actor ?? null,
                      note: event.note,
                      referenceHash: event.referenceHash,
                    }))}
                    emptyMessage="Chưa có sự kiện xử lý nào được ghi nhận."
                  />
                </div>
              </>
            )}
          </div>

          {/* Footer Actions */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/80 flex flex-col gap-2.5 text-xs shrink-0">
            {resolution && !isOwner && (
              <div className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded-xl border border-amber-200 font-medium">
                Tài khoản của bạn có quyền xem (Viewer/Member). Chỉ Chủ sở hữu (Owner) mới có quyền
                thao tác xử lý hoàn tiền hoặc thử giao lại.
              </div>
            )}

            {actionError && (
              <div className="text-[11px] text-rose-700 bg-rose-50 p-2.5 rounded-xl border border-rose-200 font-medium flex items-center justify-between gap-2">
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => fetchDetail()}
                  className="font-semibold underline shrink-0"
                >
                  Tải lại
                </button>
              </div>
            )}

            {confirmRetryDelivery && fulfillmentAvailability.canRetryDelivery && (
              <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-amber-900 font-medium">
                  Xác nhận gửi lại mã sản phẩm qua Telegram cho đơn{' '}
                  <span className="font-mono font-bold">{resolution?.publicCode}</span>?
                </p>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={() => setConfirmRetryDelivery(false)}
                    className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-slate-700 font-medium hover:bg-slate-50 disabled:opacity-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={handleRetryDelivery}
                    className="px-3 py-1 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    {actionLoading === 'retry-delivery' && (
                      <RefreshCw className="w-3 h-3 animate-spin" />
                    )}
                    <span>Xác nhận thử giao lại</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {resolution?.refundActions?.RECONCILE.enabled && isOwner && !showReconcileForm && (
                  <button type="button" onClick={() => setShowReconcileForm(true)} disabled={actionLoading !== null} className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold disabled:opacity-50">Ghi nhận đối soát</button>
                )}
                {/* Action: REVIEW */}
                {resolution?.canReview && isOwner && (
                  <>
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={handleReview}
                      className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                    >
                      {actionLoading === 'review' && (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>Tiếp nhận xem xét</span>
                    </button>
                  </>
                )}

                {/* Action: RECORD PENDING CONFIRMATION */}
                {resolution?.refundActions?.REJECTED.enabled && isOwner && !showRejectConfirm && (
                  <button type="button" disabled={actionLoading !== null} onClick={() => setShowRejectConfirm(true)} className="px-3 py-1.5 rounded-xl border border-rose-300 bg-white text-rose-700 font-semibold disabled:opacity-50">Từ chối hoàn</button>
                )}
                {resolution?.refundActions?.RECORD_MANUAL_REFUND.enabled && isOwner && !showEvidenceForm && (
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={() => setShowEvidenceForm(true)}
                    className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>Ghi nhận hoàn thủ công</span>
                  </button>
                )}

                {/* Action: VERIFY REFUND */}
                {resolution?.canVerifyRefund && isOwner && (
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={() => setShowVerifyConfirm(true)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Xác minh hoàn tiền</span>
                  </button>
                )}

                {/* Action: RETRY DELIVERY (only via canonical shared availability + confirm) */}
                {fulfillmentAvailability.canRetryDelivery && !confirmRetryDelivery && (
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={() => setConfirmRetryDelivery(true)}
                    className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${actionLoading === 'retry-delivery' ? 'animate-spin' : ''}`}
                    />
                    <span>Thử giao lại</span>
                  </button>
                )}

                {resolution && resolution.paymentState !== 'PAID' && (
                  <Link
                    href={paymentsHref}
                    onClick={onClose}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-brand-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-brand-600" />
                    <span>Mở trang Thanh toán</span>
                  </Link>
                )}

                {resolution && (
                  <Link
                    href={fulfillmentHref}
                    onClick={onClose}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-brand-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <Truck className="w-3.5 h-3.5 text-brand-600" />
                    <span>Mở Vận hành đơn</span>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
