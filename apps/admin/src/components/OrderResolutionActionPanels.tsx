'use client';

import React from 'react';
import { ArrowLeft, X } from 'lucide-react';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import type { StatusMeta } from '@/lib/formatters';
import type { ActiveActionPanel, ResolutionActionPlan } from '@/lib/resolution-view';
import { ReconcilePanel } from './ReconcilePanel';
import { ManualRefundPanel } from './ManualRefundPanel';
import { RejectPanel } from './RejectPanel';
import { VerifyRefundPanel } from './VerifyRefundPanel';
import { RetryDeliveryPanel } from './RetryDeliveryPanel';

interface OrderResolutionActionPanelsProps {
  activePanel: Exclude<ActiveActionPanel, null>;
  resolution: AdminOrderResolutionDto;
  purchaseStage: Pick<StatusMeta, 'label'> | null;
  fulfillmentStage: Pick<StatusMeta, 'label'> | null;
  actionPlan: Pick<ResolutionActionPlan, 'manualTransferFrozenNote'>;
  fulfillmentHref: string;
  paymentsHref: string;
  verifiedCapturedAmount: number | null;
  panelFocusRef: React.Ref<HTMLButtonElement>;
  actionLoading: string | null;
  panelError: string | null;
  onClose: () => void;
  closePanel: () => void;
  reconcileReason: string;
  setReconcileReason: (value: string) => void;
  reconcileReference: string;
  setReconcileReference: (value: string) => void;
  reconcileHash: string;
  setReconcileHash: (value: string) => void;
  handleReconcileSubmit: React.FormEventHandler<HTMLFormElement>;
  manualAmount: string;
  setManualAmount: (value: string) => void;
  manualTransferredAt: string;
  setManualTransferredAt: (value: string) => void;
  evidenceReference: string;
  setEvidenceReference: (value: string) => void;
  evidenceHash: string;
  setEvidenceHash: (value: string) => void;
  manualReason: string;
  setManualReason: (value: string) => void;
  manualConfirmed: boolean;
  setManualConfirmed: (value: boolean) => void;
  handleManualRefundSubmit: React.FormEventHandler<HTMLFormElement>;
  rejectReason: string;
  setRejectReason: (value: string) => void;
  handleRejectSubmit: React.FormEventHandler<HTMLFormElement>;
  handleVerifyRefundSubmit: () => void;
  handleRetryDeliverySubmit: () => void;
  currentLocalDateTimeMax: () => string;
}

function panelTitle(
  activePanel: OrderResolutionActionPanelsProps['activePanel'],
  resolution: AdminOrderResolutionDto,
) {
  if (activePanel === 'reconcile') return 'Ghi nhận đối soát nguồn';
  if (activePanel === 'manual-refund') return 'Ghi nhận đã hoàn tiền (thủ công)';
  if (activePanel === 'reject') return 'Từ chối yêu cầu hoàn tiền';
  if (activePanel === 'verify-refund') return 'Xác minh hoàn tiền';
  const deliveryChannel = (resolution as { deliveryChannel?: string }).deliveryChannel;
  if (deliveryChannel === 'WEBSITE') return 'Xác nhận thử cấp quyền Website';
  if (deliveryChannel === 'TELEGRAM') return 'Xác nhận thử giao lại Telegram';
  return 'Xác nhận thử giao lại';
}

export function OrderResolutionActionPanels(props: OrderResolutionActionPanelsProps) {
  const { activePanel, resolution, panelFocusRef, actionLoading, closePanel } = props;

  return (
    <div
      role="region"
      aria-label="Biểu mẫu xác nhận thao tác xử lý"
      className="absolute inset-0 z-20 bg-white dark:bg-slate-900 flex flex-col animate-fade-in"
    >
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            ref={panelFocusRef}
            type="button"
            disabled={actionLoading !== null}
            onClick={closePanel}
            aria-label="Quay lại chi tiết xử lý"
            className="control-icon-compact border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {panelTitle(activePanel, resolution)}
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              {resolution.publicCode} • Lần cập nhật #{resolution.revision ?? '—'}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={actionLoading !== null}
          onClick={closePanel}
          aria-label="Đóng biểu mẫu"
          className="control-icon text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 justify-center"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {activePanel === 'reconcile' && <ReconcilePanel {...props} />}
      {activePanel === 'manual-refund' && <ManualRefundPanel {...props} />}
      {activePanel === 'reject' && <RejectPanel {...props} />}
      {activePanel === 'verify-refund' && <VerifyRefundPanel {...props} />}
      {activePanel === 'retry-delivery' && <RetryDeliveryPanel {...props} />}
    </div>
  );
}
