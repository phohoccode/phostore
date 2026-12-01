'use client';

import React, { useEffect, useState } from 'react';
import { ModalDialog } from './ModalDialog';
import { OrderResolutionActionPanels } from './OrderResolutionActionPanels';
import {
  OrderResolutionBody,
  OrderResolutionFooter,
  OrderResolutionHeader,
} from './OrderResolutionSections';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { useOrderResolutionData } from '@/lib/use-order-resolution-data';
import { useOrderResolutionActions } from '@/lib/use-order-resolution-actions';
import { useOrderResolutionForm } from '@/lib/use-order-resolution-form';
import {
  formatCurrencyVnd,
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

function currentLocalDateTimeMax(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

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

  const [copied, setCopied] = useState(false);

  const { resolution, setResolution, orderDetail, isLoading, error, fetchDetail } =
    useOrderResolutionData({
      orderId,
      isOpen,
      dataProvider,
      handleAuthError,
    });

  const resolutionForm = useOrderResolutionForm(resolution);
  const {
    activePanel,
    showMobileOverflow,
    setShowMobileOverflow,
    actionError,
    setActionError,
    panelError,
    setPanelError,
    reconcileReason,
    setReconcileReason,
    reconcileReference,
    setReconcileReference,
    reconcileHash,
    setReconcileHash,
    manualAmount,
    setManualAmount,
    manualTransferredAt,
    setManualTransferredAt,
    manualReason,
    setManualReason,
    manualConfirmed,
    setManualConfirmed,
    evidenceReference,
    setEvidenceReference,
    evidenceHash,
    setEvidenceHash,
    rejectReason,
    setRejectReason,
    panelFocusRef,
    resetForms,
    closePanel,
    openPanel,
  } = resolutionForm;

  useEffect(() => {
    if (isOpen && orderId) {
      resetForms();
    }
  }, [isOpen, orderId, resetForms]);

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
    fetchDetail: async () => {
      await fetchDetail();
    },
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

  const triggerFooterAction = (id: ResolutionFooterActionId, triggerEl?: HTMLElement | null) => {
    const panelMap: Partial<Record<ResolutionFooterActionId, Parameters<typeof openPanel>[0]>> = {
      RECONCILE: 'reconcile',
      RECORD_MANUAL_REFUND: 'manual-refund',
      REJECTED: 'reject',
      REFUNDED: 'verify-refund',
      RETRY_DELIVERY: 'retry-delivery',
    };
    if (id === 'REVIEW') {
      void handleReview();
      return;
    }
    const targetPanel = panelMap[id];
    if (targetPanel) openPanel(targetPanel, triggerEl);
  };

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
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-[520px] max-h-[92vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 rounded-none relative overflow-hidden">
          <OrderResolutionHeader
            resolution={resolution}
            orderDetail={orderDetail}
            paymentStage={paymentStage}
            productTitle={productTitle}
            quantity={quantity}
            isLoading={isLoading}
            actionLoading={actionLoading}
            copied={copied}
            onCopyCode={() => void handleCopyCode()}
            onRefresh={() => void fetchDetail()}
            onClose={onClose}
          />

          <OrderResolutionBody
            resolution={resolution}
            orderDetail={orderDetail}
            isLoading={isLoading}
            error={error}
            actionPlan={actionPlan}
            refundStatusPres={refundStatusPres}
            paymentStage={paymentStage}
            purchaseStage={purchaseStage}
            fulfillmentStage={fulfillmentStage}
            verifiedCapturedAmount={verifiedCapturedAmount}
            orderStages={orderStages}
            paymentsHref={paymentsHref}
            onRefresh={() => void fetchDetail()}
            onClose={onClose}
          />

          <OrderResolutionFooter
            resolution={resolution}
            actionPlan={actionPlan}
            actionError={actionError}
            actionLoading={actionLoading}
            showMobileOverflow={showMobileOverflow}
            paymentsHref={paymentsHref}
            fulfillmentHref={fulfillmentHref}
            onToggleMobileOverflow={() => setShowMobileOverflow((prev) => !prev)}
            onTriggerAction={triggerFooterAction}
            onRefresh={() => void fetchDetail()}
            onClose={onClose}
          />

          {activePanel && resolution && (
            <OrderResolutionActionPanels
              activePanel={activePanel}
              resolution={resolution}
              purchaseStage={purchaseStage}
              fulfillmentStage={fulfillmentStage}
              actionPlan={actionPlan}
              fulfillmentHref={fulfillmentHref}
              paymentsHref={paymentsHref}
              verifiedCapturedAmount={verifiedCapturedAmount}
              panelFocusRef={panelFocusRef}
              actionLoading={actionLoading}
              panelError={panelError}
              onClose={onClose}
              closePanel={closePanel}
              reconcileReason={reconcileReason}
              setReconcileReason={setReconcileReason}
              reconcileReference={reconcileReference}
              setReconcileReference={setReconcileReference}
              reconcileHash={reconcileHash}
              setReconcileHash={setReconcileHash}
              handleReconcileSubmit={handleReconcileSubmit}
              manualAmount={manualAmount}
              setManualAmount={setManualAmount}
              manualTransferredAt={manualTransferredAt}
              setManualTransferredAt={setManualTransferredAt}
              evidenceReference={evidenceReference}
              setEvidenceReference={setEvidenceReference}
              evidenceHash={evidenceHash}
              setEvidenceHash={setEvidenceHash}
              manualReason={manualReason}
              setManualReason={setManualReason}
              manualConfirmed={manualConfirmed}
              setManualConfirmed={setManualConfirmed}
              handleManualRefundSubmit={handleManualRefundSubmit}
              rejectReason={rejectReason}
              setRejectReason={setRejectReason}
              handleRejectSubmit={handleRejectSubmit}
              handleVerifyRefundSubmit={handleVerifyRefundSubmit}
              handleRetryDeliverySubmit={handleRetryDeliverySubmit}
              currentLocalDateTimeMax={currentLocalDateTimeMax}
            />
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
