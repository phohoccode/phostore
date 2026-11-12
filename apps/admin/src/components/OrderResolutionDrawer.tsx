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
  Upload,
  Hash,
} from 'lucide-react';
import type {
  AdminOrderResolutionDto,
  AdminOrderDetail,
  RefundAdminAction,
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
import { Checkbox } from './Checkbox';
import { ModalDialog } from './ModalDialog';
import { OperationalTimeline } from './OperationalTimeline';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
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
import {
  computeSha256HexFromBytes,
  computeSha256HexFromText,
  deriveResolutionActionPlan,
  formatResolutionMutationError,
  getRefundRequestStatusPresentation,
  isValidSha256Hex,
  validateManualRefundInput,
  validateReconcileInput,
  validateRejectReason,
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

const MAX_EVIDENCE_HASH_FILE_BYTES = 50 * 1024 * 1024;

interface Sha256EvidenceInputProps {
  label: string;
  value: string;
  onChange: (nextHash: string) => void;
  disabled?: boolean;
  canGenerateFromFields: boolean;
  emptyFieldsHint: string;
  onBuildTextPayload: () => string;
  readOnlyNotice?: boolean;
}

function Sha256EvidenceInput({
  label,
  value,
  onChange,
  disabled = false,
  canGenerateFromFields,
  emptyFieldsHint,
  onBuildTextPayload,
}: Sha256EvidenceInputProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [helperNote, setHelperNote] = useState<string | null>(null);
  const [helperError, setHelperError] = useState<string | null>(null);
  const [isHashing, setIsHashing] = useState(false);

  const trimmed = value.trim();
  const validHex = isValidSha256Hex(trimmed);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setHelperError(null);
    setHelperNote(null);

    if (file.size > MAX_EVIDENCE_HASH_FILE_BYTES) {
      setHelperError('Tệp vượt quá 50 MB. Hãy chọn ảnh chụp màn hình hoặc biên lai nhỏ hơn.');
      return;
    }

    setIsHashing(true);
    try {
      const buffer = await file.arrayBuffer();
      const digest = await computeSha256HexFromBytes(buffer);
      onChange(digest);
      setHelperNote(`Đã tính SHA-256 cục bộ từ tệp "${file.name}" (tệp không tải lên máy chủ).`);
    } catch (err) {
      setHelperError(err instanceof Error ? err.message : 'Không thể tính SHA-256 từ tệp này.');
    } finally {
      setIsHashing(false);
    }
  };

  const handleGenerateFromText = async () => {
    setHelperError(null);
    setHelperNote(null);
    if (!canGenerateFromFields) {
      setHelperError(emptyFieldsHint);
      return;
    }
    setIsHashing(true);
    try {
      const payload = onBuildTextPayload();
      const digest = await computeSha256HexFromText(payload);
      onChange(digest);
      setHelperNote('Đã tạo SHA-256 cục bộ từ mã hồ sơ và ghi chú đối soát đã nhập.');
    } catch (err) {
      setHelperError(err instanceof Error ? err.message : 'Không thể tạo mã SHA-256.');
    } finally {
      setIsHashing(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-slate-800 space-y-1">
        <span>{label}</span>
        <input
          type="text"
          required
          pattern="[a-fA-F0-9]{64}"
          disabled={disabled || isHashing}
          value={value}
          onChange={(e) => {
            setHelperNote(null);
            setHelperError(null);
            onChange(e.target.value);
          }}
          placeholder="Chọn file bên dưới để tự điền hoặc dán chuỗi 64 ký tự hex"
          className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-normal text-slate-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
      </label>

      <div className="flex items-center justify-between text-[10px]">
        <span className={validHex ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
          Độ dài: {trimmed.length} / 64 ký tự {validHex ? '• Hợp lệ' : ''}
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 space-y-2">
        <p className="text-[11px] text-slate-600 leading-relaxed">
          Chứng từ được băm <strong>SHA-256 ngay trên trình duyệt</strong> để đối chiếu toàn vẹn
          (ảnh chụp/biên lai gốc <strong>không gửi</strong> lên máy chủ). Chọn ảnh chụp màn hình
          biên lai/cổng SumiStore, hoặc tạo nhanh từ nội dung đã nhập bên trên:
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.pdf,.txt,.log,.json,.csv"
          onChange={handleFileChange}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled || isHashing}
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-brand-600 shrink-0" />
            <span>Chọn ảnh / PDF tính SHA-256</span>
          </button>

          <button
            type="button"
            disabled={disabled || isHashing}
            onClick={() => void handleGenerateFromText()}
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Hash className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Tạo từ nội dung đã nhập</span>
          </button>
        </div>

        {helperNote && (
          <p className="text-[11px] text-emerald-700 font-medium leading-snug">{helperNote}</p>
        )}
        {helperError && (
          <p role="alert" className="text-[11px] text-rose-700 font-medium leading-snug">
            {helperError}
          </p>
        )}
      </div>
    </div>
  );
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
      setIsLoading(true);
      setError(null);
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
          setError('Chưa tải được thao tác xử lý. Thử lại.');
        }

        if (ordData.status === 'fulfilled') {
          setOrderDetail(ordData.value);
        }
      } catch (err: unknown) {
        if (signal?.aborted) return;
        if (handleAuthError(err)) return;
        setError('Chưa tải được thao tác xử lý. Thử lại.');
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
      resetForms();
      return () => controller.abort();
    }
    setResolution(null);
    setOrderDetail(null);
    setError(null);
  }, [isOpen, orderId, fetchDetail, resetForms]);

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

  const handleMutationError = async (
    err: unknown,
    action: RefundAdminAction,
    target: 'panel' | 'footer',
  ) => {
    if (handleAuthError(err)) return;
    const formatted = formatResolutionMutationError(err, action);
    if (target === 'panel') {
      setPanelError(formatted.message);
    } else {
      setActionError(formatted.message);
    }
    const notifyKey =
      action === 'REVIEW'
        ? 'resolutionReview'
        : action === 'RECONCILE'
          ? 'resolutionReconcile'
          : action === 'REJECTED'
            ? 'resolutionRejected'
            : action === 'REFUNDED'
              ? 'resolutionRefunded'
              : 'resolutionPendingConfirmation';
    notifications.error(err, notifyKey);
    if (formatted.shouldRefresh) {
      await fetchDetail();
    }
  };

  // 1. REVIEW: Claim REQUESTED -> REVIEW
  const handleReview = async () => {
    if (actionLock.current || !resolution || !actionPlan.isOwner || resolution.revision == null)
      return;
    actionLock.current = true;
    setActionLoading('REVIEW');
    setActionError(null);
    try {
      const updated = await dataProvider.updateOrderResolution(resolution.orderId, 'REVIEW', {
        revision: resolution.revision,
      });
      setResolution(updated);
      notifications.success('resolutionReview');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      await handleMutationError(err, 'REVIEW', 'footer');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  // 2. RECONCILE: Record supplier reconciliation observation
  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPanelError(null);
    const validationError = validateReconcileInput({
      reason: reconcileReason,
      reference: reconcileReference,
      hash: reconcileHash,
    });
    if (validationError) {
      setPanelError(validationError);
      return;
    }
    if (actionLock.current || !resolution || !actionPlan.isOwner || resolution.revision == null)
      return;
    actionLock.current = true;
    setActionLoading('RECONCILE');
    try {
      const updated = await dataProvider.updateOrderResolution(resolution.orderId, 'RECONCILE', {
        revision: resolution.revision,
        reason: reconcileReason.trim(),
        reference: reconcileReference.trim(),
        hash: reconcileHash.trim().toLowerCase(),
      });
      setResolution(updated);
      closePanel();
      setReconcileReason('');
      setReconcileReference('');
      setReconcileHash('');
      notifications.success('resolutionReconcile');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      await handleMutationError(err, 'RECONCILE', 'panel');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  // 3. RECORD_MANUAL_REFUND: Bookkeeping manual transfer -> PENDING_CONFIRMATION
  const handleManualRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPanelError(null);
    const expectedAmountVnd =
      resolution?.refundRequest?.amountVnd ?? resolution?.capturedAmountVnd ?? null;
    const validationError = validateManualRefundInput({
      amountVndRaw: manualAmount,
      expectedAmountVnd,
      reference: evidenceReference,
      hash: evidenceHash,
      transferredAt: manualTransferredAt,
      reason: manualReason,
      confirmedTransferred: manualConfirmed,
    });
    if (validationError) {
      setPanelError(validationError);
      return;
    }
    if (actionLock.current || !resolution || !actionPlan.isOwner || resolution.revision == null)
      return;
    actionLock.current = true;
    setActionLoading('RECORD_MANUAL_REFUND');
    try {
      const updated = await dataProvider.updateOrderResolution(
        resolution.orderId,
        'RECORD_MANUAL_REFUND',
        {
          revision: resolution.revision,
          amountVnd: Number(manualAmount),
          method: 'BANK_TRANSFER',
          transferredAt: new Date(manualTransferredAt).toISOString(),
          reference: evidenceReference.trim(),
          hash: evidenceHash.trim().toLowerCase(),
          reason: manualReason.trim(),
          confirmedTransferred: true,
        },
      );
      setResolution(updated);
      closePanel();
      notifications.success('resolutionPendingConfirmation');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      await handleMutationError(err, 'RECORD_MANUAL_REFUND', 'panel');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  // 4. REJECTED: Reject with mandatory customer-facing reason
  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPanelError(null);
    const validationError = validateRejectReason(rejectReason);
    if (validationError) {
      setPanelError(validationError);
      return;
    }
    if (actionLock.current || !resolution || !actionPlan.isOwner || resolution.revision == null)
      return;
    actionLock.current = true;
    setActionLoading('REJECTED');
    try {
      const updated = await dataProvider.updateOrderResolution(resolution.orderId, 'REJECTED', {
        revision: resolution.revision,
        reason: rejectReason.trim(),
      });
      setResolution(updated);
      closePanel();
      setRejectReason('');
      notifications.success('resolutionRejected');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      await handleMutationError(err, 'REJECTED', 'panel');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  // 5. REFUNDED: Verify through trusted bank/provider verifier (only when server enables)
  const handleVerifyRefundSubmit = async () => {
    setPanelError(null);
    if (actionLock.current || !resolution || !actionPlan.isOwner || resolution.revision == null)
      return;
    actionLock.current = true;
    setActionLoading('REFUNDED');
    try {
      const updated = await dataProvider.updateOrderResolution(resolution.orderId, 'REFUNDED', {
        revision: resolution.revision,
      });
      setResolution(updated);
      closePanel();
      notifications.success('resolutionRefunded');
      onResolutionUpdated?.(resolution.orderId);
    } catch (err: unknown) {
      await handleMutationError(err, 'REFUNDED', 'panel');
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  // 6. RETRY_DELIVERY (Fulfillment safety boundary)
  const fulfillmentAvailability = getFulfillmentActionAvailability(resolution, user?.role);

  const handleRetryDeliverySubmit = async () => {
    if (actionLock.current || !resolution || !fulfillmentAvailability.canRetryDelivery) return;
    actionLock.current = true;
    setActionLoading('RETRY_DELIVERY');
    setPanelError(null);
    try {
      const result = await executeFulfillmentAction({
        orderId: resolution.orderId,
        action: 'retry-delivery',
        userRole: user?.role,
        subject: resolution,
        dataProvider,
        handleAuthError,
        onSuccess: async () => {
          closePanel();
          await fetchDetail();
          onResolutionUpdated?.(resolution.orderId);
        },
        onAfterRefresh: async () => {
          await fetchDetail();
        },
        onNotifySuccess: (key) => notifications.success(key),
        onNotifyError: (err, key) => notifications.error(err, key),
      });
      if (!result.ok && result.message) {
        setPanelError(result.message);
      }
    } finally {
      actionLock.current = false;
      setActionLoading(null);
    }
  };

  const actionPlan = deriveResolutionActionPlan(resolution, user?.role);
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
    ? `/payments?order=${encodeURIComponent(resolution.publicCode)}&search=${encodeURIComponent(resolution.publicCode)}`
    : '/payments';
  const fulfillmentHref = resolution
    ? `/fulfillment?order=${encodeURIComponent(resolution.publicCode)}&orderId=${encodeURIComponent(resolution.orderId)}`
    : '/fulfillment';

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
          ? 'border border-rose-200 bg-white hover:bg-rose-50 text-rose-700'
          : 'border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 shadow-xs';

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
        if (activePanel) closePanel();
        else if (showMobileOverflow) setShowMobileOverflow(false);
        else onClose();
      }}
    >
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-[520px] max-h-[92vh] sm:max-h-full sm:h-full bg-white shadow-2xl flex flex-col border-t border-slate-200 sm:border-t-0 sm:border-l sm:border-slate-200 rounded-t-2xl sm:rounded-none relative overflow-hidden">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-200/80 flex flex-col bg-slate-50/70 shrink-0">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
            <div className="flex items-start justify-between gap-2 w-full">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900">Xử lý đơn & Hoàn tiền</h3>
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
                    <div className="h-6 w-24 bg-slate-200 rounded-full animate-pulse" />
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                  <span className="font-mono font-bold text-slate-800">
                    {resolution?.publicCode ||
                      (isLoading ? 'Đang tải mã đơn...' : 'Chưa có thông tin')}
                  </span>
                  {resolution && (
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
                  {copied && (
                    <span className="text-[10px] text-emerald-600 font-semibold animate-fade-in">
                      Đã chép!
                    </span>
                  )}
                  {resolution?.revision != null && (
                    <span className="text-[11px] tabular-nums text-slate-400">
                      • Phiên bản #{resolution.revision}
                    </span>
                  )}
                  {resolution?.lastUpdatedAt && (
                    <span className="text-[11px] tabular-nums text-slate-400">
                      • {formatShortDateTimeVi(resolution.lastUpdatedAt)} (ICT)
                    </span>
                  )}
                </div>

                {resolution && (
                  <p className="text-xs text-slate-600 truncate" title={productTitle}>
                    {productTitle} · SL: <strong>{quantity ?? '—'}</strong> ·{' '}
                    <strong className="text-slate-900 tabular-nums">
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

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {isLoading && !resolution && <DrawerDetailLoadingSkeleton type="resolution" />}

            {error && !resolution && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2.5"
              >
                <div className="flex items-center gap-1.5 font-bold text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Chưa tải được thao tác xử lý. Thử lại</span>
                </div>
                <p className="text-rose-700 leading-relaxed">
                  Không thể đọc đầy đủ trạng thái và quyền thao tác xử lý đơn hàng từ máy chủ.
                </p>
                <button
                  type="button"
                  onClick={() => fetchDetail()}
                  className="px-3 py-1.5 bg-white border border-rose-300 rounded-xl font-semibold text-rose-700 hover:bg-rose-100/60 transition-colors"
                >
                  Thử lại
                </button>
              </div>
            )}

            {resolution && (
              <>
                {/* SLA Overdue Notice */}
                {resolution.slaOverdue && (
                  <div className="p-3.5 rounded-2xl bg-rose-50/90 border border-rose-200 text-xs text-rose-900 space-y-1">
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

                {/* Rejected Refund Explanation Banner */}
                {resolution.refundRequest?.status === 'REJECTED' && (
                  <div
                    role="status"
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50 text-xs text-slate-800 flex items-start gap-2.5"
                  >
                    <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <div className="space-y-1 leading-relaxed">
                      <p className="font-semibold text-slate-900">
                        Đã từ chối hoàn tiền · Đơn vẫn chờ xử lý giao/nguồn
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Yêu cầu hoàn tiền đã chuyển sang <strong>Đã từ chối</strong>. Đơn vẫn giữ
                        trong danh sách vì đã thu tiền nhưng nguồn hàng (
                        <strong>{purchaseStage?.label ?? resolution.purchaseState}</strong>) và giao
                        Telegram (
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
                      className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/80 text-xs text-amber-950 space-y-1.5"
                    >
                      <p className="font-semibold text-amber-900">Cần đối soát nguồn:</p>
                      <p className="leading-relaxed">
                        Đơn đã thanh toán, chưa xác minh kết quả mua nguồn. Cần đối soát trước khi
                        quyết định hoàn tiền.
                      </p>
                      {actionPlan.blockedExplanation && (
                        <p className="text-[11px] text-amber-800/90 leading-relaxed">
                          {actionPlan.blockedExplanation}
                        </p>
                      )}
                    </div>
                  )}

                {/* Wait Provider Verification Context Banner */}
                {resolution.nextStep === 'WAIT_PROVIDER_VERIFICATION' && (
                  <div
                    role="status"
                    className="p-3.5 rounded-2xl border border-blue-200 bg-blue-50/70 text-xs text-blue-950 flex items-start gap-2.5"
                  >
                    <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 leading-relaxed">
                      <p className="font-semibold text-blue-900">
                        Đang chờ xác minh độc lập từ ngân hàng
                      </p>
                      <p className="text-[11px] text-blue-900/90">
                        Chứng từ chuyển khoản đã được lưu. Hệ thống chưa cấu hình kênh xác minh hoàn
                        tiền tự động nên chưa chốt sang trạng thái <strong>Đã hoàn</strong>.
                      </p>
                    </div>
                  </div>
                )}

                {/* Summary Card */}
                <div className="rounded-2xl border border-slate-200 p-4 bg-white space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <ShoppingBag className="w-4 h-4 text-slate-500" />
                    Thông tin đơn hàng & Thanh toán
                  </h4>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 text-[11px]">Tổng tiền đơn hàng:</span>
                      <p className="font-bold text-slate-900 text-sm mt-0.5 tabular-nums">
                        {formatCurrencyVnd(resolution.amountVnd, 'Chưa xác định')}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px]">Thực thu đã xác minh:</span>
                      <p
                        className={`font-bold text-sm mt-0.5 tabular-nums ${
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
                      <span className="text-slate-400 text-[11px]">Tiền tệ:</span>
                      <p className="font-medium text-slate-800 mt-0.5">
                        {resolution.capturedCurrency || resolution.currency}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px]">Cập nhật gần nhất:</span>
                      <p className="font-medium text-slate-800 mt-0.5 tabular-nums">
                        {formatDateTimeVi(resolution.lastUpdatedAt)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3-Axis Progress Card */}
                <div className="rounded-2xl border border-slate-200 p-4 bg-white space-y-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-brand-600" />
                      Tiến trình 3 khâu xử lý đơn
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      Tách riêng thanh toán payOS, mua nguồn SumiStore và giao hàng Telegram. Thanh
                      toán thành công không đồng nghĩa đã giao hàng hoặc đã hoàn tiền.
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

                {/* Refund Request Card */}
                {resolution.refundRequest && refundStatusPres && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-slate-500" />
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
                        <span className="text-slate-400 text-[11px]">Số tiền yêu cầu:</span>
                        <p className="font-bold text-slate-900 text-sm mt-0.5 tabular-nums">
                          {formatCurrencyVnd(resolution.refundRequest.amountVnd)}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[11px]">Thời điểm yêu cầu:</span>
                        <p className="font-medium text-slate-800 mt-0.5 text-[11px] tabular-nums">
                          {formatDateTimeVi(resolution.refundRequest.createdAt)}
                        </p>
                      </div>
                    </div>

                    {resolution.refundRequest.status === 'REJECTED' &&
                      resolution.refundRequest.rejectionReason && (
                        <div className="text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 space-y-0.5">
                          <span className="text-[11px] font-semibold text-slate-600 block">
                            Lý do từ chối đã gửi khách hàng:
                          </span>
                          <p className="leading-relaxed">
                            {resolution.refundRequest.rejectionReason}
                          </p>
                        </div>
                      )}

                    {resolution.refundRequest.status === 'REFUNDED' && (
                      <div className="text-xs p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-900 flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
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
                      <div className="text-[11px] p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
                        <span className="font-semibold text-slate-800">Thông báo khách hàng:</span>{' '}
                        {formatRecoveryNoticeEventLabel(resolution.recoveryNotice.event)} (
                        {formatRecoveryNoticeStateLabel(resolution.recoveryNotice.state)}) •{' '}
                        {formatShortDateTimeVi(resolution.recoveryNotice.updatedAt)}
                      </div>
                    )}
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
          <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-slate-50/95 flex flex-col gap-2 text-xs shrink-0 relative">
            {resolution && !actionPlan.contractAvailable && (
              <div
                role="alert"
                className="text-[11px] text-amber-900 bg-amber-50 p-2.5 rounded-xl border border-amber-200 font-medium flex items-center justify-between gap-2"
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
              <div className="text-[11px] text-slate-700 bg-white px-2.5 py-2 rounded-xl border border-slate-200 leading-relaxed">
                {actionPlan.blockedExplanation}
              </div>
            )}

            {actionError && (
              <div
                role="alert"
                className="text-[11px] text-rose-700 bg-rose-50 p-2.5 rounded-xl border border-rose-200 font-medium flex items-center justify-between gap-2"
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
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-brand-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    <span>Mở trang Thanh toán</span>
                  </Link>
                )}
                {resolution && (
                  <Link
                    href={fulfillmentHref}
                    onClick={onClose}
                    className="h-9 px-3 rounded-xl text-center justify-center border border-slate-200 bg-white hover:bg-slate-50 text-brand-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap"
                  >
                    <Truck className="w-3.5 h-3.5 text-brand-600 shrink-0" />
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
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-brand-700 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs truncate"
                >
                  <Truck className="w-3.5 h-3.5 text-brand-600 shrink-0" />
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
                    className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold inline-flex items-center gap-1 hover:bg-slate-50"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                    <span>Thao tác khác</span>
                  </button>

                  {showMobileOverflow && (
                    <div
                      role="menu"
                      className="absolute right-0 bottom-11 w-56 rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5 space-y-1 z-30"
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
                              ? 'text-rose-700 hover:bg-rose-50'
                              : 'text-slate-700 hover:bg-slate-100'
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
                          className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-brand-700 hover:bg-slate-100 flex items-center gap-2"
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
                          className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-brand-700 hover:bg-slate-100 flex items-center gap-2"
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
              className="absolute inset-0 z-20 bg-white flex flex-col animate-fade-in"
            >
              {/* Sub-Panel Sticky Header */}
              <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    ref={panelFocusRef}
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={closePanel}
                    aria-label="Quay lại chi tiết xử lý"
                    className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors disabled:opacity-50"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 truncate">
                      {activePanel === 'reconcile'
                        ? 'Ghi nhận đối soát nguồn'
                        : activePanel === 'manual-refund'
                          ? 'Ghi nhận đã hoàn tiền (thủ công)'
                          : activePanel === 'reject'
                            ? 'Từ chối yêu cầu hoàn tiền'
                            : activePanel === 'verify-refund'
                              ? 'Xác minh hoàn tiền'
                              : 'Xác nhận thử giao lại Telegram'}
                    </h4>
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      {resolution.publicCode} • Phiên bản #{resolution.revision ?? '—'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={actionLoading !== null}
                  onClick={closePanel}
                  aria-label="Đóng biểu mẫu"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 1. RECONCILE PANEL */}
              {activePanel === 'reconcile' && (
                <form onSubmit={handleReconcileSubmit} className="flex-1 flex flex-col min-h-0">
                  <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                    <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/80 text-xs text-amber-950 space-y-2">
                      <div className="font-semibold text-amber-900">
                        Tình trạng nguồn hàng hiện tại
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-amber-800/80 block">Trạng thái mua nguồn:</span>
                          <span className="font-semibold text-amber-950">
                            {purchaseStage?.label ?? resolution.purchaseState}
                          </span>
                        </div>
                        <div>
                          <span className="text-amber-800/80 block">Số lần worker thử:</span>
                          <span className="font-semibold text-amber-950 tabular-nums">
                            {resolution.supplierEvidenceRedacted?.attemptCount ?? 0} lần
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-amber-900/90 leading-relaxed pt-1 border-t border-amber-200/70">
                        Chưa có API tra cứu trạng thái tự động từ SumiStore. Thao tác này lưu ghi
                        nhận đối soát vào lịch sử kiểm toán và <strong>không tự gọi mua lại</strong>{' '}
                        hay mở khóa hoàn tiền ngay.
                      </p>
                      <div className="flex flex-wrap gap-3 pt-1">
                        <Link
                          href={fulfillmentHref}
                          onClick={onClose}
                          className="text-[11px] font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Mở Vận hành đơn</span>
                        </Link>
                        <Link
                          href={paymentsHref}
                          onClick={onClose}
                          className="text-[11px] font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>Xem Thanh toán</span>
                        </Link>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="block text-xs font-semibold text-slate-800 space-y-1">
                        <span>Kết quả/việc cần xử lý tiếp *</span>
                        <textarea
                          required
                          minLength={3}
                          maxLength={500}
                          rows={3}
                          value={reconcileReason}
                          onChange={(e) => setReconcileReason(e.target.value)}
                          placeholder="Ví dụ: Đã kiểm tra lịch sử cổng SumiStore, giao dịch timeout đang chờ đối tác xác nhận..."
                          className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
                        />
                      </label>

                      <label className="block text-xs font-semibold text-slate-800 space-y-1">
                        <span>Mã hồ sơ/chứng từ đã che thông tin nhạy cảm *</span>
                        <input
                          type="text"
                          required
                          maxLength={160}
                          value={reconcileReference}
                          onChange={(e) => setReconcileReference(e.target.value)}
                          placeholder="Ví dụ: SUMI-CASE-20261112"
                          className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
                        />
                      </label>

                      <Sha256EvidenceInput
                        label="SHA-256 chứng từ *"
                        value={reconcileHash}
                        onChange={setReconcileHash}
                        disabled={actionLoading !== null}
                        canGenerateFromFields={
                          Boolean(reconcileReference.trim()) && reconcileReason.trim().length >= 3
                        }
                        emptyFieldsHint="Hãy nhập kết quả đối soát và mã hồ sơ trước khi tạo SHA-256 từ nội dung."
                        onBuildTextPayload={() =>
                          [
                            'RECONCILE',
                            resolution.orderId,
                            resolution.publicCode,
                            `ref=${reconcileReference.trim()}`,
                            `reason=${reconcileReason.trim()}`,
                          ].join('|')
                        }
                      />
                    </div>

                    {panelError && (
                      <p
                        role="alert"
                        className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium"
                      >
                        {panelError}
                      </p>
                    )}
                  </div>

                  <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={closePanel}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading !== null}
                      className="h-9 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                    >
                      {actionLoading === 'RECONCILE' && (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>
                        {actionLoading === 'RECONCILE' ? 'Đang lưu…' : 'Lưu ghi nhận đối soát'}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {/* 2. MANUAL REFUND PANEL */}
              {activePanel === 'manual-refund' && (
                <form onSubmit={handleManualRefundSubmit} className="flex-1 flex flex-col min-h-0">
                  <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                    <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500 block">Thực thu đã xác minh:</span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {formatCurrencyVnd(verifiedCapturedAmount, 'Chưa xác minh')}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Số tiền cần hoàn khớp:</span>
                          <span className="font-bold text-emerald-700 tabular-nums">
                            {formatCurrencyVnd(
                              resolution.refundRequest?.amountVnd ?? verifiedCapturedAmount,
                              'Chưa xác minh',
                            )}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Nguồn hàng:</span>
                          <span className="font-medium text-slate-800">{purchaseStage?.label}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Giao Telegram:</span>
                          <span className="font-medium text-slate-800">
                            {fulfillmentStage?.label}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed pt-1.5 border-t border-slate-200/80">
                        Hệ thống không hỗ trợ hoàn tiền tự động qua payOS. Thao tác này ghi nhận
                        chuyển khoản thủ công sang trạng thái <strong>Đang chờ xác nhận</strong>{' '}
                        (không tự đánh dấu Đã hoàn).
                      </p>
                    </div>

                    {actionPlan.manualTransferFrozenNote && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                        {actionPlan.manualTransferFrozenNote}
                      </div>
                    )}

                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block text-xs font-semibold text-slate-800 space-y-1">
                          <span>Số tiền đã chuyển (VND) *</span>
                          <input
                            type="number"
                            min={1}
                            required
                            value={manualAmount}
                            onChange={(e) => setManualAmount(e.target.value)}
                            className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 tabular-nums"
                          />
                        </label>
                        <div className="text-xs font-semibold text-slate-800 space-y-1">
                          <span>Kênh chuyển khoản</span>
                          <div className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-xs font-medium text-slate-700">
                            Chuyển khoản ngân hàng
                          </div>
                        </div>
                      </div>

                      <label className="block text-xs font-semibold text-slate-800 space-y-1">
                        <span>Thời điểm đã chuyển khoản *</span>
                        <input
                          type="datetime-local"
                          required
                          max={currentLocalDateTimeMax()}
                          value={manualTransferredAt}
                          onChange={(e) => setManualTransferredAt(e.target.value)}
                          className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900"
                        />
                      </label>

                      <label className="block text-xs font-semibold text-slate-800 space-y-1">
                        <span>Mã tham chiếu ngân hàng (Reference) *</span>
                        <input
                          type="text"
                          required
                          maxLength={160}
                          value={evidenceReference}
                          onChange={(e) => setEvidenceReference(e.target.value)}
                          placeholder="Ví dụ: FT24110712345678"
                          className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900"
                        />
                      </label>

                      <Sha256EvidenceInput
                        label="Mã băm chứng từ SHA-256 (64 ký tự hex) *"
                        value={evidenceHash}
                        onChange={setEvidenceHash}
                        disabled={actionLoading !== null}
                        canGenerateFromFields={
                          Boolean(evidenceReference.trim()) &&
                          Boolean(manualTransferredAt) &&
                          manualReason.trim().length >= 3
                        }
                        emptyFieldsHint="Hãy nhập thời điểm chuyển khoản, mã tham chiếu ngân hàng và ghi chú đối soát trước khi tạo SHA-256."
                        onBuildTextPayload={() =>
                          [
                            'MANUAL_REFUND',
                            resolution.orderId,
                            resolution.publicCode,
                            `amount=${manualAmount.trim()}`,
                            `at=${manualTransferredAt}`,
                            `ref=${evidenceReference.trim()}`,
                            `note=${manualReason.trim()}`,
                          ].join('|')
                        }
                      />

                      <label className="block text-xs font-semibold text-slate-800 space-y-1">
                        <span>Ghi chú & chứng cứ đối soát *</span>
                        <textarea
                          required
                          minLength={3}
                          maxLength={500}
                          rows={2}
                          value={manualReason}
                          onChange={(e) => setManualReason(e.target.value)}
                          placeholder="Ghi nhận nội bộ Admin đối chiếu sao kê/biên lai đã che thông tin nhạy cảm..."
                          className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900"
                        />
                      </label>

                      <label
                        className={`flex items-start gap-2.5 p-3 rounded-xl border text-[11px] cursor-pointer select-none transition-colors ${
                          manualConfirmed
                            ? 'border-brand-300 bg-brand-50/50 text-slate-800'
                            : 'border-slate-200 bg-slate-50/80 hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <Checkbox
                          wrapperClassName="mt-0.5"
                          checked={manualConfirmed}
                          onChange={(e) => setManualConfirmed(e.target.checked)}
                        />
                        <span className="leading-relaxed">
                          Tôi xác nhận đã chuyển khoản thực tế đúng số tiền trên và thông tin khớp
                          chứng từ ngân hàng (thao tác này chuyển sang trạng thái{' '}
                          <strong>Đang chờ xác nhận</strong>, không tự động chốt Đã hoàn).
                        </span>
                      </label>
                    </div>

                    {panelError && (
                      <p
                        role="alert"
                        className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium"
                      >
                        {panelError}
                      </p>
                    )}
                  </div>

                  <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={closePanel}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading !== null}
                      className="h-9 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                    >
                      {actionLoading === 'RECORD_MANUAL_REFUND' && (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>Lưu ghi nhận hoàn thủ công</span>
                    </button>
                  </div>
                </form>
              )}

              {/* 3. REJECT PANEL */}
              {activePanel === 'reject' && (
                <form onSubmit={handleRejectSubmit} className="flex-1 flex flex-col min-h-0">
                  <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                    <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 text-xs text-rose-950 space-y-1.5">
                      <div className="flex items-center gap-1.5 font-bold text-rose-900">
                        <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Lưu ý thông báo khách hàng</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-rose-900">
                        Lý do từ chối sẽ được gửi trực tiếp cho khách hàng qua Telegram và lưu vĩnh
                        viễn vào lịch sử đơn hàng. Không nhập thông tin nội bộ, token hoặc khóa bảo
                        mật.
                      </p>
                    </div>

                    <label className="block text-xs font-semibold text-slate-800 space-y-1.5">
                      <span>Lý do từ chối gửi khách hàng *</span>
                      <textarea
                        required
                        minLength={3}
                        maxLength={500}
                        rows={4}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Nhập lý do rõ ràng, lịch sự (3–500 ký tự)..."
                        className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
                      />
                      <span className="text-[10px] font-normal text-slate-400 block">
                        {rejectReason.trim().length} / 500 ký tự
                      </span>
                    </label>

                    {panelError && (
                      <p
                        role="alert"
                        className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium"
                      >
                        {panelError}
                      </p>
                    )}
                  </div>

                  <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={closePanel}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading !== null || rejectReason.trim().length < 3}
                      className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                    >
                      {actionLoading === 'REJECTED' && (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>Xác nhận từ chối</span>
                    </button>
                  </div>
                </form>
              )}

              {/* 4. VERIFY REFUND PANEL */}
              {activePanel === 'verify-refund' && (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Xác minh hoàn tiền qua kênh tin cậy</span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">
                        Hệ thống sẽ đối chiếu số tiền ({formatCurrencyVnd(verifiedCapturedAmount)}),
                        mã tham chiếu và mã băm chứng từ với kênh xác minh ngân hàng độc lập. Chỉ
                        khi xác minh hợp lệ mới chuyển sang trạng thái <strong>Đã hoàn</strong>.
                      </p>
                    </div>

                    {panelError && (
                      <p
                        role="alert"
                        className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium"
                      >
                        {panelError}
                      </p>
                    )}
                  </div>

                  <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={closePanel}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={handleVerifyRefundSubmit}
                      className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                    >
                      {actionLoading === 'REFUNDED' && (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>Xác minh ngay</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 5. RETRY DELIVERY PANEL */}
              {activePanel === 'retry-delivery' && (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                      <div className="font-bold text-amber-900">
                        Xác nhận gửi lại mã sản phẩm qua Telegram
                      </div>
                      <p className="text-amber-900/90 leading-relaxed">
                        Thao tác này chỉ xếp hàng gửi lại tin nhắn Telegram cho đơn{' '}
                        <span className="font-mono font-bold">{resolution.publicCode}</span> và
                        không gọi mua lại hàng từ nhà cung cấp SumiStore.
                      </p>
                    </div>

                    {panelError && (
                      <p
                        role="alert"
                        className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium"
                      >
                        {panelError}
                      </p>
                    )}
                  </div>

                  <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={closePanel}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading !== null}
                      onClick={handleRetryDeliverySubmit}
                      className="h-9 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                    >
                      {actionLoading === 'RETRY_DELIVERY' && (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>Xác nhận thử giao lại</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
