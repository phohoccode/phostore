'use client';

import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Sha256EvidenceInput } from './Sha256EvidenceInput';
import { Checkbox } from './Checkbox';
import { formatCurrencyVnd } from '@/lib/formatters';
import type { StatusMeta } from '@/lib/formatters';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import type { ResolutionActionPlan } from '@/lib/resolution-view';

interface ManualRefundPanelProps {
  resolution: AdminOrderResolutionDto;
  verifiedCapturedAmount: number | null;
  purchaseStage: Pick<StatusMeta, 'label'> | null;
  fulfillmentStage: Pick<StatusMeta, 'label'> | null;
  actionPlan: Pick<ResolutionActionPlan, 'manualTransferFrozenNote'>;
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
  actionLoading: string | null;
  handleManualRefundSubmit: React.FormEventHandler<HTMLFormElement>;
  closePanel: () => void;
  panelError: string | null;
  currentLocalDateTimeMax: () => string;
}

export function ManualRefundPanel(props: ManualRefundPanelProps) {
  const {
    resolution,
    verifiedCapturedAmount,
    purchaseStage,
    fulfillmentStage,
    actionPlan,
    manualAmount,
    setManualAmount,
    manualTransferredAt,
    setManualTransferredAt,
    evidenceReference,
    setEvidenceReference,
    evidenceHash,
    setEvidenceHash,
    manualReason,
    setManualReason,
    manualConfirmed,
    setManualConfirmed,
    actionLoading,
    handleManualRefundSubmit,
    closePanel,
    panelError,
    currentLocalDateTimeMax,
  } = props;
  return (
    <form onSubmit={handleManualRefundSubmit} className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Thực thu đã xác minh:</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatCurrencyVnd(verifiedCapturedAmount, 'Chưa xác minh')}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Số tiền cần hoàn khớp:</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatCurrencyVnd(
                  resolution.refundRequest?.amountVnd ?? verifiedCapturedAmount,
                  'Chưa xác minh',
                )}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Nguồn hàng:</span>
              <span className="font-medium text-slate-800 dark:text-slate-200">{purchaseStage?.label}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">
                {(resolution as { deliveryChannel?: string })?.deliveryChannel === 'WEBSITE'
                  ? 'Giao Website:'
                  : (resolution as { deliveryChannel?: string })?.deliveryChannel === 'TELEGRAM'
                    ? 'Giao Telegram:'
                    : 'Giao hàng:'}
              </span>
              <span className="font-medium text-slate-800 dark:text-slate-200">{fulfillmentStage?.label}</span>
            </div>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed pt-1.5 border-t border-slate-200/80 dark:border-slate-700">
            Hệ thống không hỗ trợ hoàn tiền tự động qua payOS. Thao tác này ghi nhận chuyển khoản
            thủ công sang trạng thái <strong>Đang chờ xác nhận</strong> (không tự đánh dấu Đã hoàn).
          </p>
        </div>

        {actionPlan.manualTransferFrozenNote && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200">
            {actionPlan.manualTransferFrozenNote}
          </div>
        )}

        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 space-y-1">
              <span>Số tiền đã chuyển (VND) *</span>
              <input
                type="number"
                min={1}
                required
                value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)}
                className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-normal text-slate-900 dark:text-slate-100 tabular-nums focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
              />
            </label>
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 space-y-1">
              <span>Kênh chuyển khoản</span>
              <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300">
                Chuyển khoản ngân hàng
              </div>
            </div>
          </div>

          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 space-y-1">
            <span>Thời điểm đã chuyển khoản *</span>
            <input
              type="datetime-local"
              required
              max={currentLocalDateTimeMax()}
              value={manualTransferredAt}
              onChange={(e) => setManualTransferredAt(e.target.value)}
              className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-normal text-slate-900 dark:text-slate-100 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 space-y-1">
            <span>Mã tham chiếu ngân hàng (Reference) *</span>
            <input
              type="text"
              required
              maxLength={160}
              value={evidenceReference}
              onChange={(e) => setEvidenceReference(e.target.value)}
              placeholder="Ví dụ: FT24110712345678"
              className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-normal text-slate-900 dark:text-slate-100 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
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

          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 space-y-1">
            <span>Ghi chú & chứng cứ đối soát *</span>
            <textarea
              required
              minLength={3}
              maxLength={500}
              rows={2}
              value={manualReason}
              onChange={(e) => setManualReason(e.target.value)}
              placeholder="Ghi nhận nội bộ Admin đối chiếu sao kê/biên lai đã che thông tin nhạy cảm..."
              className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-normal text-slate-900 dark:text-slate-100 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
          </label>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border text-[11px] cursor-pointer select-none transition-colors ${
              manualConfirmed
                ? 'border-brand-300 dark:border-brand-800 bg-brand-50/50 dark:bg-brand-950/40 text-slate-800 dark:text-slate-200'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Checkbox
              wrapperClassName="mt-0.5"
              checked={manualConfirmed}
              onChange={(e) => setManualConfirmed(e.target.checked)}
            />
            <span className="leading-relaxed">
              Tôi xác nhận đã chuyển khoản thực tế đúng số tiền trên và thông tin khớp chứng từ ngân
              hàng (thao tác này chuyển sang trạng thái <strong>Đang chờ xác nhận</strong>, không tự
              động chốt Đã hoàn).
            </span>
          </label>
        </div>

        {panelError && (
          <p
            role="alert"
            className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-400 font-medium"
          >
            {panelError}
          </p>
        )}
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-end gap-2 shrink-0">
        <button
          type="button"
          disabled={actionLoading !== null}
          onClick={closePanel}
          className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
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
  );
}
