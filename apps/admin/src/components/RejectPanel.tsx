'use client';

import React from 'react';
import { Ban, RefreshCw } from 'lucide-react';

interface RejectPanelProps {
  rejectReason: string;
  setRejectReason: (value: string) => void;
  actionLoading: string | null;
  handleRejectSubmit: React.FormEventHandler<HTMLFormElement>;
  closePanel: () => void;
  panelError: string | null;
}

export function RejectPanel(props: RejectPanelProps) {
  const {
    rejectReason,
    setRejectReason,
    actionLoading,
    handleRejectSubmit,
    closePanel,
    panelError,
  } = props;
  return (
    <form onSubmit={handleRejectSubmit} className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 text-xs text-rose-950 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-rose-900">
            <Ban className="w-4 h-4 text-rose-600 shrink-0" />
            <span>Lưu ý thông báo khách hàng</span>
          </div>
          <p className="text-[11px] leading-relaxed text-rose-900">
            Lý do từ chối sẽ được gửi trực tiếp cho khách hàng và lưu vĩnh viễn vào lịch sử đơn
            hàng. Không nhập thông tin nội bộ, token hoặc khóa bảo mật.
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
          {actionLoading === 'REJECTED' && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
          <span>Xác nhận từ chối</span>
        </button>
      </div>
    </form>
  );
}
