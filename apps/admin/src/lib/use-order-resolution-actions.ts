'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { AdminOrderResolutionDto, RefundAdminAction, RefundAdminActionInput } from '@sumistore/contracts';
import type { useNotifications } from './notifications';
import type { AdminDataProvider } from './admin-data-provider';
import { executeFulfillmentAction, getFulfillmentActionAvailability } from './fulfillment-actions';
import {
  formatResolutionMutationError,
  validateManualRefundInput,
  validateReconcileInput,
  validateRejectReason,
  type ResolutionActionPlan,
} from './resolution-view';
import { executeResolutionMutation } from './order-resolution-actions';

type Notifications = Pick<ReturnType<typeof useNotifications>, 'success' | 'error'>;

export function useOrderResolutionActions(options: {
  resolution: AdminOrderResolutionDto | null;
  userRole: string | null | undefined;
  actionPlan: ResolutionActionPlan;
  dataProvider: AdminDataProvider;
  handleAuthError: (error: unknown) => boolean;
  notifications: Notifications;
  onResolutionUpdated?: (orderId: string) => void;
  setResolution: (resolution: AdminOrderResolutionDto) => void;
  fetchDetail: () => Promise<void>;
  closePanel: () => void;
  reconcileReason: string;
  reconcileReference: string;
  reconcileHash: string;
  manualAmount: string;
  manualTransferredAt: string;
  manualReason: string;
  manualConfirmed: boolean;
  evidenceReference: string;
  evidenceHash: string;
  rejectReason: string;
  setPanelError: (value: string | null) => void;
  setActionError: (value: string | null) => void;
  resetReconcile: () => void;
  resetReject: () => void;
}) {
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const actionLock = useRef(false);
  const session = useRef(0);
  useEffect(() => {
    session.current += 1;
    return () => { session.current += 1; };
  }, []);
  const {
    resolution,
    actionPlan,
    userRole,
    dataProvider,
    handleAuthError,
    notifications,
    onResolutionUpdated,
    setResolution,
    fetchDetail,
    closePanel,
    setPanelError,
    setActionError,
  } = options;

  const mutationError = useCallback(
    async (error: unknown, action: RefundAdminAction, target: 'panel' | 'footer') => {
      if (handleAuthError(error)) return;
      const formatted = formatResolutionMutationError(error, action);
      (target === 'panel' ? setPanelError : setActionError)(formatted.message);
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
      notifications.error(error, notifyKey);
      if (formatted.shouldRefresh) await fetchDetail();
    },
    [fetchDetail, handleAuthError, notifications, setActionError, setPanelError],
  );

  const runMutation = useCallback(
    async (
      action: RefundAdminAction,
      input: Omit<RefundAdminActionInput, 'revision'> = {},
      target: 'panel' | 'footer',
    ) => {
      if (actionLock.current || !resolution || !actionPlan.isOwner || resolution.revision == null)
        return false;
      actionLock.current = true;
      const generation = session.current;
      const isCurrent = () => generation === session.current;
      setActionLoading(action);
      if (target === 'panel') setPanelError(null);
      else setActionError(null);
      try {
        const succeeded = await executeResolutionMutation({
          provider: dataProvider,
          resolution,
          action,
          input,
          onSuccess: async (updated) => {
            if (!isCurrent()) return;
            setResolution(updated);
            options.setPanelError(null);
            options.setActionError(null);
            options.onResolutionUpdated?.(resolution.orderId);
            if (target === 'panel') options.closePanel();
            options.notifications.success(
              action === 'REVIEW'
                ? 'resolutionReview'
                : action === 'RECONCILE'
                  ? 'resolutionReconcile'
                  : action === 'REJECTED'
                    ? 'resolutionRejected'
                    : action === 'REFUNDED'
                      ? 'resolutionRefunded'
                      : 'resolutionPendingConfirmation',
            );
          },
          onError: (error) => { if (isCurrent()) return mutationError(error, action, target); },
        });
        return succeeded && isCurrent();
      } finally {
        actionLock.current = false;
        if (isCurrent()) setActionLoading(null);
      }
    },
    [
      actionPlan.isOwner,
      dataProvider,
      mutationError,
      options,
      resolution,
      setActionError,
      setPanelError,
      setResolution,
    ],
  );

  const handleReview = useCallback(() => runMutation('REVIEW', {}, 'footer'), [runMutation]);

  const handleReconcileSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const error = validateReconcileInput({
        reason: options.reconcileReason,
        reference: options.reconcileReference,
        hash: options.reconcileHash,
      });
      if (error) return setPanelError(error);
      const succeeded = await runMutation(
        'RECONCILE',
        {
          reason: options.reconcileReason.trim(),
          reference: options.reconcileReference.trim(),
          hash: options.reconcileHash.trim().toLowerCase(),
        },
        'panel',
      );
      if (succeeded) options.resetReconcile();
    },
    [options, runMutation, setPanelError],
  );

  const handleManualRefundSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const expectedAmountVnd =
        resolution?.refundRequest?.amountVnd ?? resolution?.capturedAmountVnd ?? null;
      const error = validateManualRefundInput({
        amountVndRaw: options.manualAmount,
        expectedAmountVnd,
        reference: options.evidenceReference,
        hash: options.evidenceHash,
        transferredAt: options.manualTransferredAt,
        reason: options.manualReason,
        confirmedTransferred: options.manualConfirmed,
      });
      if (error) return setPanelError(error);
      await runMutation(
        'RECORD_MANUAL_REFUND',
        {
          amountVnd: Number(options.manualAmount),
          method: 'BANK_TRANSFER',
          transferredAt: new Date(options.manualTransferredAt).toISOString(),
          reference: options.evidenceReference.trim(),
          hash: options.evidenceHash.trim().toLowerCase(),
          reason: options.manualReason.trim(),
          confirmedTransferred: true,
        },
        'panel',
      );
    },
    [options, resolution, runMutation, setPanelError],
  );

  const handleRejectSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const error = validateRejectReason(options.rejectReason);
      if (error) return setPanelError(error);
      const succeeded = await runMutation(
        'REJECTED',
        { reason: options.rejectReason.trim() },
        'panel',
      );
      if (succeeded) options.resetReject();
    },
    [options, runMutation, setPanelError],
  );

  const handleVerifyRefundSubmit = useCallback(
    () => runMutation('REFUNDED', {}, 'panel'),
    [runMutation],
  );

  const handleRetryDeliverySubmit = useCallback(async () => {
    if (actionLock.current || !resolution) return;
    const availability = getFulfillmentActionAvailability(resolution, userRole);
    if (!availability.canRetryDelivery) return;
    actionLock.current = true;
    const generation = session.current;
    const isCurrent = () => generation === session.current;
    setActionLoading('RETRY_DELIVERY');
    setPanelError(null);
    try {
      const result = await executeFulfillmentAction({
        orderId: resolution.orderId,
        action: 'retry-delivery',
        userRole,
        subject: resolution,
        dataProvider,
        handleAuthError: (error) => !isCurrent() || handleAuthError(error),
        onSuccess: async () => {
          if (!isCurrent()) return;
          closePanel();
          await fetchDetail();
          if (isCurrent()) onResolutionUpdated?.(resolution.orderId);
        },
        onAfterRefresh: async () => { if (isCurrent()) await fetchDetail(); },
        onNotifySuccess: (key) => { if (isCurrent()) notifications.success(key); },
        onNotifyError: (error, key) => { if (isCurrent()) notifications.error(error, key); },
      });
      if (isCurrent() && !result.ok && result.message) setPanelError(result.message);
    } finally {
      actionLock.current = false;
      if (isCurrent()) setActionLoading(null);
    }
  }, [
    closePanel,
    dataProvider,
    fetchDetail,
    handleAuthError,
    notifications,
    onResolutionUpdated,
    resolution,
    setPanelError,
    userRole,
  ]);

  return {
    actionLoading,
    handleReview,
    handleReconcileSubmit,
    handleManualRefundSubmit,
    handleRejectSubmit,
    handleVerifyRefundSubmit,
    handleRetryDeliverySubmit,
  };
}
