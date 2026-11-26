'use client';

import React from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { formatCurrencyVnd } from '@/lib/formatters';

interface VerifyRefundPanelProps {
  verifiedCapturedAmount: number | null;
  actionLoading: string | null;
  handleVerifyRefundSubmit: () => void;
  closePanel: () => void;
  panelError: string | null;
}

export function VerifyRefundPanel(props: VerifyRefundPanelProps) {
  const {
    verifiedCapturedAmount,
    actionLoading,
    handleVerifyRefundSubmit,
    closePanel,
    panelError,
  } = props;
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        <div className="p-4 rounded-none bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Xác minh hoàn tiền qua kênh tin cậy</span>
          </div>
          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
            Hệ thống sẽ đối chiếu số tiền ({formatCurrencyVnd(verifiedCapturedAmount)}), mã tham
            chiếu và mã băm chứng từ với kênh xác minh ngân hàng độc lập. Chỉ khi xác minh hợp lệ
            mới chuyển sang trạng thái <strong>Đã hoàn</strong>.
          </p>
        </div>

        {panelError && (
          <p
            role="alert"
            className="p-2.5 rounded-none bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-400 font-medium"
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
          className="control px-3.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 justify-center"
        >
          Hủy
        </button>
        <button
          type="submit"
          disabled={actionLoading !== null}
          onClick={handleVerifyRefundSubmit}
          className="control px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
        >
          {actionLoading === 'REFUNDED' && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
          <span>Xác minh ngay</span>
        </button>
      </div>
    </div>
  );
}
