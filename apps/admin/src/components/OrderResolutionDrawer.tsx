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
  ShieldCheck,
  Ban,
  ArrowLeft,
  MoreHorizontal,
  Info,
} from 'lucide-react';
import type {
  AdminOrderResolutionDto,
  AdminOrderDetail,
} from '@sumistore/contracts';
import {
  ActionBadge,
  OrderStatusBadge,
  ResolutionStatusBadge,
  OverdueBadge,
  RefundStatusBadge,
  StatusBadge,
  inferBadgeToneFromClasses,
} from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { Sha256EvidenceInput } from './Sha256EvidenceInput';
import { Checkbox } from './Checkbox';
import { ModalDialog } from './ModalDialog';
import { OperationalTimeline } from './OperationalTimeline';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { useOrderResolutionActions } from '@/lib/use-order-resolution-actions';
import { ReconcilePanel } from './ReconcilePanel';
import { ManualRefundPanel } from './ManualRefundPanel';
import { RejectPanel } from './RejectPanel';
import { VerifyRefundPanel } from './VerifyRefundPanel';
import { RetryDeliveryPanel } from './RetryDeliveryPanel';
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
import {
  deriveResolutionActionPlan,
  getRefundRequestStatusPresentation,
  type ResolutionFooterActionId,
} from '@/lib/resolution-view';

interface OrderResolutionDrawerProps {
  orderId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onResolutionUpdated?: (orderId: string) => void;
}

type ActiveActionPanel =
  null | 'reconcile' | 'manual-refund' | 'reject' | 'verify-refund' | 'retry-delivery';

function currentLocalDateTimeMax(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

const ACTION_BUTTON_LABELS: Record<ResolutionFooterActionId, string> = {
  REVIEW: 'Tiếp nhận xem xét',
  RECONCILE: 'Ghi nhận đối soát',
  RECORD_MANUAL_REFUND: 'Ghi nhận hoàn thủ công',
  REFUNDED: 'Xác minh hoàn tiền',
  REJECTED: 'Từ chối hoàn',
  RETRY_DELIVERY: 'Thử giao lại',
};

export function OrderResolutionDrawer(props: OrderResolutionDrawerProps) {
  if (!props.isOpen || !props.orderId) return null;
  return <OrderResolutionSession key={props.orderId} {...props} />;
}

function OrderResolutionSession({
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
  const [activePanel, setActivePanel] = useState<ActiveActionPanel>(null);
  const [showMobileOverflow, setShowMobileOverflow] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);

  // Reconcile fields
  const [reconcileReason, setReconcileReason] = useState('');
  const [reconcileReference, setReconcileReference] = useState('');
  const [reconcileHash, setReconcileHash] = useState('');

  // Manual refund fields
  const [manualAmount, setManualAmount] = useState('');
  const [manualTransferredAt, setManualTransferredAt] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const [evidenceReference, setEvidenceReference] = useState('');
  const [evidenceHash, setEvidenceHash] = useState('');

  // Rejection field
  const [rejectReason, setRejectReason] = useState('');

  const panelFocusRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  useEffect(() => () => detailRequest.current?.abort(), []);

  const resetForms = useCallback(() => {
    setActivePanel(null);
    setShowMobileOverflow(false);
    setActionError(null);
    setPanelError(null);
    setReconcileReason('');
    setReconcileReference('');
    setReconcileHash('');
    setManualAmount('');
    setManualTransferredAt('');
    setManualReason('');
    setManualConfirmed(false);
    setEvidenceReference('');
    setEvidenceHash('');
    setRejectReason('');
  }, []);

  const closePanel = useCallback(() => {
    setActivePanel(null);
    setPanelError(null);
    const opener = lastTriggerRef.current;
    lastTriggerRef.current = null;
    if (opener && opener.isConnected) {
      queueMicrotask(() => opener.focus({ preventScroll: true }));
    }
  }, []);

  const openPanel = useCallback(
    (panel: Exclude<ActiveActionPanel, null>, triggerEl?: HTMLElement | null) => {
      lastTriggerRef.current = triggerEl ?? (document.activeElement as HTMLElement | null);
      setShowMobileOverflow(false);
      setPanelError(null);
      setActionError(null);
      if (panel === 'manual-refund' && resolution) {
        const expected =
          resolution.refundRequest?.amountVnd ??
          resolution.capturedAmountVnd ??
          resolution.amountVnd;
        setManualAmount(expected != null ? String(expected) : '');
        setManualConfirmed(false);
      }
      setActivePanel(panel);
    },
    [resolution],
  );

  useEffect(() => {
    if (activePanel && panelFocusRef.current) {
      panelFocusRef.current.focus({ preventScroll: true });
    }
  }, [activePanel]);

  const fetchDetail = useCallback(
    async (signal?: AbortSignal) => {
      if (!orderId) return;
      detailRequest.current?.abort();
      const controller = new AbortController();
      detailRequest.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;
      setIsLoading(true);
      setError(null);
      try {
        const [resData, ordData] = await Promise.allSettled([
          dataProvider.getOrderResolution(orderId, { signal: requestSignal }),
          dataProvider.getOrder(orderId, { signal: requestSignal }),
        ]);

        if (requestSignal.aborted) return;

        if (resData.status === 'fulfilled') {
          setResolution((current) => {
            const currentRevision = current?.revision ?? -1;
            const nextRevision = resData.value.revision ?? -1;
            return current && currentRevision > nextRevision ? current : resData.value;
          });
        } else {
          if (handleAuthError(resData.reason)) return;
          setError('Chưa tải được thao tác xử lý. Thử lại.');
        }

        if (ordData.status === 'fulfilled') {
          setOrderDetail(ordData.value);
        }
      } catch (err: unknown) {
        if (requestSignal.aborted) return;
        if (handleAuthError(err)) return;
        setError('Chưa tải được thao tác xử lý. Thử lại.');
      } finally {
        if (!requestSignal.aborted) setIsLoading(false);
      }
    },
    [orderId, dataProvider, handleAuthError],
  );

  useEffect(() => {
    if (isOpen && orderId) {
      const controller = new AbortController();
      fetchDetail(controller.signal);
      resetForms();
      return () => controller.abort();
    }
    setResolution(null);
    setOrderDetail(null);
    setError(null);
  }, [isOpen, orderId, fetchDetail, resetForms]);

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

  const actionPlan = deriveResolutionActionPlan(resolution, user?.role);
  const {
    actionLoading,
    handleReview,
    handleReconcileSubmit,
    handleManualRefundSubmit,
    handleRejectSubmit,
    handleVerifyRefundSubmit,
    handleRetryDeliverySubmit,
  } = useOrderResolutionActions({
    resolution,
    userRole: user?.role,
    actionPlan,
    dataProvider,
    handleAuthError,
    notifications,
    onResolutionUpdated,
    setResolution,
    fetchDetail: async () => { await fetchDetail(); },
    closePanel,
    reconcileReason,
    reconcileReference,
    reconcileHash,
    manualAmount,
    manualTransferredAt,
    manualReason,
    manualConfirmed,
    evidenceReference,
    evidenceHash,
    rejectReason,
    setPanelError,
    setActionError,
    resetReconcile: () => {
      setReconcileReason('');
      setReconcileReference('');
      setReconcileHash('');
    },
    resetReject: () => setRejectReason(''),
  });

  const refundStatusPres = resolution ? getRefundRequestStatusPresentation(resolution) : null;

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
    ? `/admin/payments?order=${encodeURIComponent(resolution.publicCode)}&search=${encodeURIComponent(resolution.publicCode)}`
    : '/admin/payments';
  const fulfillmentHref = resolution
    ? `/admin/fulfillment?order=${encodeURIComponent(resolution.publicCode)}&orderId=${encodeURIComponent(resolution.orderId)}`
    : '/admin/fulfillment';

  const triggerFooterAction = (id: ResolutionFooterActionId, triggerEl?: HTMLElement | null) => {
    if (id === 'REVIEW') {
      void handleReview();
    } else if (id === 'RECONCILE') {
      openPanel('reconcile', triggerEl);
    } else if (id === 'RECORD_MANUAL_REFUND') {
      openPanel('manual-refund', triggerEl);
    } else if (id === 'REJECTED') {
      openPanel('reject', triggerEl);
    } else if (id === 'REFUNDED') {
      openPanel('verify-refund', triggerEl);
    } else if (id === 'RETRY_DELIVERY') {
      openPanel('retry-delivery', triggerEl);
    }
  };

  const renderFooterActionButton = (
    id: ResolutionFooterActionId,
    variant: 'primary' | 'secondary' | 'danger-subtle',
    extraClass = '',
  ) => {
    const isBusy = actionLoading === id;
    const label = id === 'REVIEW' && isBusy ? 'Đang tiếp nhận...' : ACTION_BUTTON_LABELS[id];

    const variantClass =
      variant === 'primary'
        ? 'bg-brand-600 hover:bg-brand-700 text-white border border-brand-600 shadow-xs'
        : variant === 'danger-subtle'
          ? 'border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-400'
          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-xs';

    return (
      <button
        key={id}
        type="button"
        disabled={actionLoading !== null}
        onClick={(e) => triggerFooterAction(id, e.currentTarget)}
        className={`h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap ${variantClass} ${extraClass}`}
      >
        {isBusy && <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />}
        {!isBusy && id === 'RECORD_MANUAL_REFUND' && (
          <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
        )}
        {!isBusy && id === 'REFUNDED' && <ShieldCheck className="w-3.5 h-3.5 shrink-0" />}
        {!isBusy && id === 'RETRY_DELIVERY' && <RefreshCw className="w-3.5 h-3.5 shrink-0" />}
        <span>{label}</span>
      </button>
    );
  };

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
            step:
              (resolution as { deliveryChannel?: string })?.deliveryChannel === 'WEBSITE'
                ? '3. Cấp quyền nhận hàng Website'
                : (resolution as { deliveryChannel?: string })?.deliveryChannel === 'TELEGRAM'
                  ? '3. Giao qua Telegram'
                  : '3. Giao hàng cho khách',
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
        if (activePanel) closePanel();
        else if (showMobileOverflow) setShowMobileOverflow(false);
        else onClose();
      }}
    >
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-[520px] max-h-[92vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 shadow-2xl dark:shadow-[-20px_0_50px_rgba(0,0,0,0.85)] flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 dark:ring-1 dark:ring-white/10 rounded-t-2xl sm:rounded-none relative overflow-hidden">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
            <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
            <div className="flex items-start justify-between gap-2 w-full">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Xử lý đơn & Hoàn tiền</h3>
                  {resolution ? (
                    <>
                      {resolution.resolutionState === 'NONE' &&
                      resolution.paymentState !== 'PAID' ? (
                        orderDetail ? (
                          <OrderStatusBadge status={orderDetail.orderState} />
                        ) : paymentStage ? (
                          <StatusBadge
                            tone={inferBadgeToneFromClasses(paymentStage.badgeClass)}
                            dot
                            title={paymentStage.description}
                          >
                            {paymentStage.label}
                          </StatusBadge>
                        ) : null
                      ) : (
                        <ResolutionStatusBadge status={resolution.resolutionState} />
                      )}
                      {resolution.refundRequest?.status === 'REJECTED' && (
                        <RefundStatusBadge
                          status="REJECTED"
                          showDot={false}
                          labelOverride="Từ chối hoàn"
                          toneOverride="neutral"
                          title={
                            resolution.refundRequest.rejectionReason
                              ? `Đã từ chối hoàn tiền: ${resolution.refundRequest.rejectionReason}`
                              : 'Yêu cầu hoàn tiền đã bị từ chối'
                          }
                        />
                      )}
                      {resolution.slaOverdue && <OverdueBadge />}
                    </>
                  ) : isLoading ? (
                    <div className="h-6 w-24 bg-slate-200 dark:bg-slate-700 rounded-full animate-pulse" />
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {resolution?.publicCode ||
                      (isLoading ? 'Đang tải mã đơn...' : 'Chưa có thông tin')}
                  </span>
                  {resolution && (
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title="Sao chép mã đơn"
                      aria-label="Sao chép mã đơn"
                      className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {copied && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold animate-fade-in">
                      Đã chép!
                    </span>
                  )}
                  {resolution?.revision != null && (
                    <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      • Phiên bản #{resolution.revision}
                    </span>
                  )}
                  {resolution?.lastUpdatedAt && (
                    <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      • {formatShortDateTimeVi(resolution.lastUpdatedAt)} (ICT)
                    </span>
                  )}
                </div>

                {resolution && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate" title={productTitle}>
                    {productTitle} · SL: <strong>{quantity ?? '—'}</strong> ·{' '}
                    <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatCurrencyVnd(resolution.amountVnd, 'Chưa xác định')}
                    </strong>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => fetchDetail()}
                  disabled={isLoading || actionLoading !== null}
                  title="Tải lại chi tiết"
                  aria-label="Tải lại chi tiết"
                  className="p-2 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng chi tiết"
                  data-dialog-initial-focus
                  className="p-2 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {isLoading && !resolution && <DrawerDetailLoadingSkeleton type="resolution" />}

            {error && !resolution && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-800 dark:text-rose-300 space-y-2.5"
              >
                <div className="flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>Chưa tải được thao tác xử lý. Thử lại</span>
                </div>
                <p className="text-rose-700 dark:text-rose-400 leading-relaxed">
                  Không thể đọc đầy đủ trạng thái và quyền thao tác xử lý đơn hàng từ máy chủ.
                </p>
                <button
                  type="button"
                  onClick={() => fetchDetail()}
                  className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 rounded-xl font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100/60 dark:hover:bg-rose-900/60 transition-colors"
                >
                  Thử lại
                </button>
              </div>
            )}

            {resolution && (
              <>
                {/* SLA Overdue Notice */}
                {resolution.slaOverdue && (
                  <div className="p-3.5 rounded-2xl bg-rose-50/90 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-900 dark:text-rose-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>Mục tiêu xử lý 24 giờ đã quá hạn</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      Đơn hàng đã thanh toán nhưng chưa hoàn tất giao hàng sau 24 giờ.
                      {resolution.slaDueAt && (
                        <span className="block text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          Hạn xem xét: {formatDateTimeVi(resolution.slaDueAt)}
                        </span>
                      )}
                    </p>
                  </div>
                )}

                {/* Rejected Refund Explanation Banner */}
                {resolution.refundRequest?.status === 'REJECTED' && (
                  <div
                    role="status"
                    className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-800 dark:text-slate-200 flex items-start gap-2.5"
                  >
                    <Info className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 leading-relaxed">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Đã từ chối hoàn tiền · Đơn vẫn chờ xử lý giao/nguồn
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Yêu cầu hoàn tiền đã chuyển sang <strong>Đã từ chối</strong>. Đơn vẫn giữ
                        trong danh sách vì đã thu tiền nhưng nguồn hàng (
                        <strong>{purchaseStage?.label ?? resolution.purchaseState}</strong>) và giao
                        hàng (
                        <strong>{fulfillmentStage?.label ?? resolution.fulfillmentState}</strong>)
                        chưa ghi nhận hoàn tất. Hãy kiểm tra tại <strong>Vận hành đơn</strong>.
                      </p>
                    </div>
                  </div>
                )}

                {/* Supplier Ambiguous / RECONCILING Context Banner (when refund is not rejected) */}
                {resolution.refundRequest?.status !== 'REJECTED' &&
                  (resolution.nextStep === 'RECONCILE_SUPPLIER' ||
                    actionPlan.supplierAmbiguous) && (
                    <div
                      role="status"
                      className="p-3.5 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/40 text-xs text-amber-950 dark:text-amber-200 space-y-1.5"
                    >
                      <p className="font-semibold text-amber-900 dark:text-amber-300">Cần đối soát nguồn:</p>
                      <p className="leading-relaxed">
                        Đơn đã thanh toán, chưa xác minh kết quả mua nguồn. Cần đối soát trước khi
                        quyết định hoàn tiền.
                      </p>
                      {actionPlan.blockedExplanation && (
                        <p className="text-[11px] text-amber-800/90 dark:text-amber-400 leading-relaxed">
                          {actionPlan.blockedExplanation}
                        </p>
                      )}
                    </div>
                  )}

                {/* Wait Provider Verification Context Banner */}
                {resolution.nextStep === 'WAIT_PROVIDER_VERIFICATION' && (
                  <div
                    role="status"
                    className="p-3.5 rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 text-xs text-blue-950 dark:text-blue-200 flex items-start gap-2.5"
                  >
                    <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 leading-relaxed">
                      <p className="font-semibold text-blue-900 dark:text-blue-300">
                        Đang chờ xác minh độc lập từ ngân hàng
                      </p>
                      <p className="text-[11px] text-blue-900/90 dark:text-blue-400">
                        Chứng từ chuyển khoản đã được lưu. Hệ thống chưa cấu hình kênh xác minh hoàn
                        tiền tự động nên chưa chốt sang trạng thái <strong>Đã hoàn</strong>.
                      </p>
                    </div>
                  </div>
                )}

                {/* Summary Card */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 bg-white dark:bg-slate-800/50 space-y-3 shadow-xs">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                    <ShoppingBag className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    Thông tin đơn hàng & Thanh toán
                  </h4>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Tổng tiền đơn hàng:</span>
                      <p className="font-bold text-slate-900 dark:text-slate-100 text-sm mt-0.5 tabular-nums">
                        {formatCurrencyVnd(resolution.amountVnd, 'Chưa xác định')}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Thực thu đã xác minh:</span>
                      <p
                        className={`font-bold text-sm mt-0.5 tabular-nums ${
                          verifiedCapturedAmount != null ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'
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
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Tiền tệ:</span>
                      <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        {resolution.capturedCurrency || resolution.currency}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Cập nhật gần nhất:</span>
                      <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5 tabular-nums">
                        {formatDateTimeVi(resolution.lastUpdatedAt)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3-Axis Progress Card */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 bg-white dark:bg-slate-800/50 space-y-3 shadow-xs">
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                      Tiến trình 3 khâu xử lý đơn
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Tách riêng thanh toán payOS, mua nguồn SumiStore và giao hàng cho khách. Thanh
                      toán thành công không đồng nghĩa đã giao hàng hoặc đã hoàn tiền.
                    </p>
                  </div>

                  {resolution.paymentState !== 'PAID' && paymentStage && (
                    <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="leading-relaxed">
                        Giao dịch chưa xác nhận thu tiền (<strong>{paymentStage.label}</strong>).
                        Hoàn tiền chỉ khả dụng sau khi đơn ghi nhận đã thanh toán.
                      </span>
                      <Link
                        href={paymentsHref}
                        onClick={onClose}
                        className="font-semibold text-brand-700 dark:text-brand-400 hover:text-brand-800 dark:hover:text-brand-300 inline-flex items-center gap-1 hover:underline shrink-0"
                      >
                        <span>Kiểm tra thanh toán</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  )}

                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50 overflow-hidden">
                    {orderStages.map((stage) => (
                      <div
                        key={stage.step}
                        className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                            {stage.step}
                          </span>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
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

                {/* Refund Request Card */}
                {resolution.refundRequest && refundStatusPres && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/50 p-4 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                        Yêu cầu hoàn tiền
                      </h4>
                      <RefundStatusBadge
                        status={resolution.refundRequest.status}
                        labelOverride={refundStatusPres.label}
                        toneOverride={refundStatusPres.tone}
                        isAction={refundStatusPres.isAction}
                        title={refundStatusPres.description}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">Số tiền yêu cầu:</span>
                        <p className="font-bold text-slate-900 dark:text-slate-100 text-sm mt-0.5 tabular-nums">
                          {formatCurrencyVnd(resolution.refundRequest.amountVnd)}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">Thời điểm yêu cầu:</span>
                        <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5 text-[11px] tabular-nums">
                          {formatDateTimeVi(resolution.refundRequest.createdAt)}
                        </p>
                      </div>
                    </div>

                    {resolution.refundRequest.status === 'REJECTED' &&
                      resolution.refundRequest.rejectionReason && (
                        <div className="text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 space-y-0.5">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
                            Lý do từ chối đã gửi khách hàng:
                          </span>
                          <p className="leading-relaxed">
                            {resolution.refundRequest.rejectionReason}
                          </p>
                        </div>
                      )}

                    {resolution.refundRequest.status === 'REFUNDED' && (
                      <div className="text-xs p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">
                          Yêu cầu hoàn tiền đã được xác minh hoàn tất với số tiền{' '}
                          <strong className="tabular-nums">
                            {formatCurrencyVnd(resolution.refundRequest.amountVnd)}
                          </strong>
                          . Chứng từ đối soát được lưu trong lịch sử xử lý.
                        </span>
                      </div>
                    )}

                    {resolution.recoveryNotice && (
                      <div className="text-[11px] p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">Thông báo khách hàng:</span>{' '}
                        {formatRecoveryNoticeEventLabel(resolution.recoveryNotice.event)} (
                        {formatRecoveryNoticeStateLabel(resolution.recoveryNotice.state)}) •{' '}
                        {formatShortDateTimeVi(resolution.recoveryNotice.updatedAt)}
                      </div>
                    )}
                  </div>
                )}

                {/* Timeline Events */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 bg-white dark:bg-slate-800/50 space-y-3 shadow-xs">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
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
                              ? 'Lưu chứng từ chuyển khoản thủ công (chờ xác nhận)'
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

          {/* Sticky Footer Actions */}
          <div className="p-3.5 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 flex flex-col gap-2 text-xs shrink-0 relative">
            {resolution && !actionPlan.contractAvailable && (
              <div
                role="alert"
                className="text-[11px] text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-xl border border-amber-200 dark:border-amber-800/60 font-medium flex items-center justify-between gap-2"
              >
                <span>Chưa tải được thao tác xử lý. Thử lại</span>
                <button
                  type="button"
                  onClick={() => fetchDetail()}
                  className="font-semibold underline shrink-0"
                >
                  Tải lại
                </button>
              </div>
            )}

            {resolution && actionPlan.blockedExplanation && !actionPlan.supplierAmbiguous && (
              <div className="text-[11px] text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 leading-relaxed">
                {actionPlan.blockedExplanation}
              </div>
            )}

            {actionError && (
              <div
                role="alert"
                className="text-[11px] text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 p-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 font-medium flex items-center justify-between gap-2"
              >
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

            {/* Desktop Footer Row (>= sm) */}
            <div className="hidden sm:flex items-center justify-between gap-2 flex-wrap">
              <div className="grid grid-cols-2 items-center gap-2 w-full">
                {actionPlan.primaryAction &&
                  renderFooterActionButton(actionPlan.primaryAction, 'primary')}
                {actionPlan.secondaryActions.map((actionId) =>
                  renderFooterActionButton(
                    actionId,
                    actionId === 'REJECTED' ? 'danger-subtle' : 'secondary',
                  ),
                )}
                {resolution && resolution.paymentState !== 'PAID' && (
                  <Link
                    href={paymentsHref}
                    onClick={onClose}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-brand-700 dark:text-brand-400 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
                    <span>Mở trang Thanh toán</span>
                  </Link>
                )}
                {resolution && (
                  <Link
                    href={fulfillmentHref}
                    onClick={onClose}
                    className="h-9 px-3 rounded-xl text-center justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-brand-700 dark:text-brand-400 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap"
                  >
                    <Truck className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
                    <span>Mở Vận hành đơn</span>
                  </Link>
                )}
              </div>
            </div>

            {/* Mobile Footer Row (< sm): 1 Primary CTA + Overflow "Thao tác khác" + Close */}
            <div className="flex sm:hidden items-center gap-2">
              {actionPlan.primaryAction ? (
                renderFooterActionButton(actionPlan.primaryAction, 'primary', 'flex-1 min-w-0')
              ) : resolution ? (
                <Link
                  href={fulfillmentHref}
                  onClick={onClose}
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-brand-700 dark:text-brand-400 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs truncate"
                >
                  <Truck className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
                  <span className="truncate">Mở Vận hành đơn</span>
                </Link>
              ) : null}

              {(actionPlan.secondaryActions.length > 0 ||
                (actionPlan.primaryAction && resolution)) && (
                <div className="relative shrink-0">
                  <button
                    type="button"
                    aria-expanded={showMobileOverflow}
                    aria-haspopup="menu"
                    aria-label="Thao tác khác"
                    onClick={() => setShowMobileOverflow((prev) => !prev)}
                    className="h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                    <span>Thao tác khác</span>
                  </button>

                  {showMobileOverflow && (
                    <div
                      role="menu"
                      className="absolute right-0 bottom-11 w-56 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-1.5 space-y-1 z-30"
                    >
                      {actionPlan.secondaryActions.map((actionId) => (
                        <button
                          key={actionId}
                          type="button"
                          role="menuitem"
                          disabled={actionLoading !== null}
                          onClick={(e) => triggerFooterAction(actionId, e.currentTarget)}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 ${
                            actionId === 'REJECTED'
                              ? 'text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {ACTION_BUTTON_LABELS[actionId]}
                        </button>
                      ))}
                      {resolution && resolution.paymentState !== 'PAID' && (
                        <Link
                          href={paymentsHref}
                          role="menuitem"
                          onClick={onClose}
                          className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-brand-700 dark:text-brand-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <CreditCard className="w-3.5 h-3.5 shrink-0" />
                          <span>Mở trang Thanh toán</span>
                        </Link>
                      )}
                      {resolution && (
                        <Link
                          href={fulfillmentHref}
                          role="menuitem"
                          onClick={onClose}
                          className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-brand-700 dark:text-brand-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Truck className="w-3.5 h-3.5 shrink-0" />
                          <span>Mở Vận hành đơn</span>
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Dedicated Sub-Dialog Panels (Focus-managed overlay inside drawer container) */}
          {activePanel && resolution && (
            <div
              role="region"
              aria-label="Biểu mẫu xác nhận thao tác xử lý"
              className="absolute inset-0 z-20 bg-white dark:bg-slate-900 flex flex-col animate-fade-in"
            >
              {/* Sub-Panel Sticky Header */}
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    ref={panelFocusRef}
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={closePanel}
                    aria-label="Quay lại chi tiết xử lý"
                    className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {activePanel === 'reconcile'
                        ? 'Ghi nhận đối soát nguồn'
                        : activePanel === 'manual-refund'
                          ? 'Ghi nhận đã hoàn tiền (thủ công)'
                          : activePanel === 'reject'
                            ? 'Từ chối yêu cầu hoàn tiền'
                            : activePanel === 'verify-refund'
                              ? 'Xác minh hoàn tiền'
                              : (resolution as { deliveryChannel?: string })?.deliveryChannel === 'WEBSITE'
                                ? 'Xác nhận thử cấp quyền Website'
                                : (resolution as { deliveryChannel?: string })?.deliveryChannel === 'TELEGRAM'
                                  ? 'Xác nhận thử giao lại Telegram'
                                  : 'Xác nhận thử giao lại'}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                      {resolution.publicCode} • Phiên bản #{resolution.revision ?? '—'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={actionLoading !== null}
                  onClick={closePanel}
                  aria-label="Đóng biểu mẫu"
                  className="p-1.5 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 1. RECONCILE PANEL */}
              {activePanel === 'reconcile' && (
                <ReconcilePanel
                  resolution={ resolution }
                  purchaseStage={ purchaseStage }
                  fulfillmentHref={ fulfillmentHref }
                  paymentsHref={ paymentsHref }
                  onClose={ onClose }
                  reconcileReason={ reconcileReason }
                  setReconcileReason={ setReconcileReason }
                  reconcileReference={ reconcileReference }
                  setReconcileReference={ setReconcileReference }
                  reconcileHash={ reconcileHash }
                  setReconcileHash={ setReconcileHash }
                  actionLoading={ actionLoading }
                  handleReconcileSubmit={ handleReconcileSubmit }
                  closePanel={ closePanel }
                  panelError={ panelError }
                />
              )}

              {activePanel === 'manual-refund' && (
                <ManualRefundPanel
                  resolution={ resolution }
                  verifiedCapturedAmount={ verifiedCapturedAmount }
                  purchaseStage={ purchaseStage }
                  fulfillmentStage={ fulfillmentStage }
                  actionPlan={ actionPlan }
                  manualAmount={ manualAmount }
                  setManualAmount={ setManualAmount }
                  manualTransferredAt={ manualTransferredAt }
                  setManualTransferredAt={ setManualTransferredAt }
                  evidenceReference={ evidenceReference }
                  setEvidenceReference={ setEvidenceReference }
                  evidenceHash={ evidenceHash }
                  setEvidenceHash={ setEvidenceHash }
                  manualReason={ manualReason }
                  setManualReason={ setManualReason }
                  manualConfirmed={ manualConfirmed }
                  setManualConfirmed={ setManualConfirmed }
                  actionLoading={ actionLoading }
                  handleManualRefundSubmit={ handleManualRefundSubmit }
                  closePanel={ closePanel }
                  panelError={ panelError }
                  currentLocalDateTimeMax={ currentLocalDateTimeMax }
                />
              )}

              {activePanel === 'reject' && (
                <RejectPanel
                  rejectReason={ rejectReason }
                  setRejectReason={ setRejectReason }
                  actionLoading={ actionLoading }
                  handleRejectSubmit={ handleRejectSubmit }
                  closePanel={ closePanel }
                  panelError={ panelError }
                />
              )}

              {activePanel === 'verify-refund' && (
                <VerifyRefundPanel
                  verifiedCapturedAmount={ verifiedCapturedAmount }
                  actionLoading={ actionLoading }
                  handleVerifyRefundSubmit={ handleVerifyRefundSubmit }
                  closePanel={ closePanel }
                  panelError={ panelError }
                />
              )}

              {activePanel === 'retry-delivery' && (
                <RetryDeliveryPanel
                  resolution={ resolution }
                  actionLoading={ actionLoading }
                  handleRetryDeliverySubmit={ handleRetryDeliverySubmit }
                  closePanel={ closePanel }
                  panelError={ panelError }
                />
              )}

            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
