'use client';

import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';

interface RetryDeliveryPanelProps {
  resolution: AdminOrderResolutionDto;
  actionLoading: string | null;
  handleRetryDeliverySubmit: () => void;
  closePanel: () => void;
  panelError: string | null;
}

export function RetryDeliveryPanel(props: RetryDeliveryPanelProps) {
  const { resolution, actionLoading, handleRetryDeliverySubmit, closePanel, panelError } = props;
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
          <div className="font-bold text-amber-900">
            {(resolution as { deliveryChannel?: string })?.deliveryChannel === 'WEBSITE'
              ? 'Xác nhận cấp lại quyền nhận hàng trên Website'
              : (resolution as { deliveryChannel?: string })?.deliveryChannel === 'TELEGRAM'
                ? 'Xác nhận gửi lại mã sản phẩm qua Telegram'
                : 'Xác nhận thử giao lại sản phẩm'}
          </div>
          <p className="text-amber-900/90 leading-relaxed">
            {(resolution as { deliveryChannel?: string })?.deliveryChannel === 'WEBSITE' ? (
              <>
                Thao tác này chỉ xếp hàng cấp lại quyền nhận hàng trên Website cho đơn{' '}
                <span className="font-mono font-bold">{resolution.publicCode}</span> và không gọi
                mua lại hàng từ nhà cung cấp SumiStore.
              </>
            ) : (resolution as { deliveryChannel?: string })?.deliveryChannel === 'TELEGRAM' ? (
              <>
                Thao tác này chỉ xếp hàng gửi lại tin nhắn Telegram cho đơn{' '}
                <span className="font-mono font-bold">{resolution.publicCode}</span> và không gọi
                mua lại hàng từ nhà cung cấp SumiStore.
              </>
            ) : (
              <>
                Thao tác này chỉ xếp hàng thử giao lại cho đơn{' '}
                <span className="font-mono font-bold">{resolution.publicCode}</span> và không gọi
                mua lại hàng từ nhà cung cấp SumiStore.
              </>
            )}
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
          {actionLoading === 'RETRY_DELIVERY' && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
          <span>Xác nhận thử giao lại</span>
        </button>
      </div>
    </div>
  );
}
