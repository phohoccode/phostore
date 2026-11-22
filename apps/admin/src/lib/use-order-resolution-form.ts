'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import type { ActiveActionPanel } from './resolution-view';

export function useOrderResolutionForm(resolution: AdminOrderResolutionDto | null) {
  const [activePanel, setActivePanel] = useState<ActiveActionPanel>(null);
  const [showMobileOverflow, setShowMobileOverflow] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [reconcileReason, setReconcileReason] = useState('');
  const [reconcileReference, setReconcileReference] = useState('');
  const [reconcileHash, setReconcileHash] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualTransferredAt, setManualTransferredAt] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const [evidenceReference, setEvidenceReference] = useState('');
  const [evidenceHash, setEvidenceHash] = useState('');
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

  return {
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
  };
}
