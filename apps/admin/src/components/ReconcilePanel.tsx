'use client';

import React from 'react';
import Link from 'next/link';
import { CreditCard, RefreshCw, Truck } from 'lucide-react';
import { Sha256EvidenceInput } from './Sha256EvidenceInput';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import type { StatusMeta } from '@/lib/formatters';

interface ReconcilePanelProps {
  resolution: AdminOrderResolutionDto;
  purchaseStage: Pick<StatusMeta, 'label'> | null;
  fulfillmentHref: string;
  paymentsHref: string;
  onClose: () => void;
  reconcileReason: string;
  setReconcileReason: (value: string) => void;
  reconcileReference: string;
  setReconcileReference: (value: string) => void;
  reconcileHash: string;
  setReconcileHash: (value: string) => void;
  actionLoading: string | null;
  handleReconcileSubmit: React.FormEventHandler<HTMLFormElement>;
  closePanel: () => void;
  panelError: string | null;
}

export function ReconcilePanel(props: ReconcilePanelProps) {
  const {
    resolution,
    purchaseStage,
    fulfillmentHref,
    paymentsHref,
    onClose,
    reconcileReason,
    setReconcileReason,
    reconcileReference,
    setReconcileReference,
    reconcileHash,
    setReconcileHash,
    actionLoading,
    handleReconcileSubmit,
    closePanel,
    panelError,
  } = props;
  return (
    <form onSubmit={handleReconcileSubmit} className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        <div className="p-3.5 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/40 text-xs text-amber-950 dark:text-amber-200 space-y-2">
          <div className="font-semibold text-amber-900 dark:text-amber-300">Tình trạng nguồn hàng hiện tại</div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <span className="text-amber-800/80 dark:text-amber-400/80 block">Trạng thái mua nguồn:</span>
              <span className="font-semibold text-amber-950 dark:text-amber-200">
                {purchaseStage?.label ?? resolution.purchaseState}
              </span>
            </div>
            <div>
              <span className="text-amber-800/80 dark:text-amber-400/80 block">Số lần worker thử:</span>
              <span className="font-semibold text-amber-950 dark:text-amber-200 tabular-nums">
                {resolution.supplierEvidenceRedacted?.attemptCount ?? 0} lần
              </span>
            </div>
          </div>
          <p className="text-[11px] text-amber-900/90 dark:text-amber-300/90 leading-relaxed pt-1 border-t border-amber-200/70 dark:border-amber-800/60">
            Chưa có API tra cứu trạng thái tự động từ SumiStore. Thao tác này lưu ghi nhận đối soát
            vào lịch sử kiểm toán và <strong>không tự gọi mua lại</strong> hay mở khóa hoàn tiền
            ngay.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href={fulfillmentHref}
              onClick={onClose}
              className="text-[11px] font-semibold text-brand-700 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Mở Vận hành đơn</span>
            </Link>
            <Link
              href={paymentsHref}
              onClick={onClose}
              className="text-[11px] font-semibold text-brand-700 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Xem Thanh toán</span>
            </Link>
          </div>
        </div>

        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 space-y-1">
            <span>Kết quả/việc cần xử lý tiếp *</span>
            <textarea
              required
              minLength={3}
              maxLength={500}
              rows={3}
              value={reconcileReason}
              onChange={(e) => setReconcileReason(e.target.value)}
              placeholder="Ví dụ: Đã kiểm tra lịch sử cổng SumiStore, giao dịch timeout đang chờ đối tác xác nhận..."
              className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-normal text-slate-900 dark:text-slate-100 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 space-y-1">
            <span>Mã hồ sơ/chứng từ đã che thông tin nhạy cảm *</span>
            <input
              type="text"
              required
              maxLength={160}
              value={reconcileReference}
              onChange={(e) => setReconcileReference(e.target.value)}
              placeholder="Ví dụ: SUMI-CASE-20261112"
              className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-normal text-slate-900 dark:text-slate-100 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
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
          {actionLoading === 'RECONCILE' && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
          <span>{actionLoading === 'RECONCILE' ? 'Đang lưu…' : 'Lưu ghi nhận đối soát'}</span>
        </button>
      </div>
    </form>
  );
}
