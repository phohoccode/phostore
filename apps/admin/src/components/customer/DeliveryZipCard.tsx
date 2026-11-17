'use client';

import React, { useState } from 'react';
import { Archive, Download, Loader2, AlertCircle, ShieldCheck, Clock } from 'lucide-react';
import { CustomerOrderWebView } from '@sumistore/contracts';
import { downloadCustomerLinkArtifact, fetchCustomerSession, triggerFileDownload, CustomerApiError } from '@/lib/customer/client';
import { CUSTOMER_ERROR_MESSAGES } from '@/lib/customer/formatters';

interface DeliveryZipCardProps {
  order: CustomerOrderWebView;
  csrfToken?: string;
  onRefreshSession?: () => Promise<string>;
}

export function DeliveryZipCard({ order, csrfToken, onRefreshSession }: DeliveryZipCardProps) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const isDelivered = order.status === 'DELIVERED';
  const artifactAvailable = order.artifactAvailable ?? order.zipAvailable;
  const canDownload = isDelivered && artifactAvailable;

  const handleDownload = async () => {
    if (!canDownload || downloading) return;
    setDownloading(true);
    setDownloadError(null);

    try {
      let token = csrfToken;
      if (!token) {
        token = onRefreshSession ? await onRefreshSession() : await fetchCustomerSession();
      }

      const { blob, filename } = await downloadCustomerLinkArtifact(order.publicCode, token);
      triggerFileDownload(blob, filename);
    } catch (err: unknown) {
      if (err instanceof CustomerApiError) {
        const errorInfo = CUSTOMER_ERROR_MESSAGES[err.code] || CUSTOMER_ERROR_MESSAGES.SERVICE_UNAVAILABLE;
        setDownloadError(errorInfo.description);
      } else {
        setDownloadError('Không thể tải tệp lúc này. Vui lòng thử lại sau.');
      }
    } finally {
      setDownloading(false);
    }
  };

  // Case 1: EXPIRED or PENDING_PAYMENT -> No delivery section shown
  if (['EXPIRED', 'PENDING_PAYMENT', 'CANCELED', 'CANCELING'].includes(order.status)) {
    return null;
  }

  // Case 2: ATTENTION / Issues
  if (order.status === 'ATTENTION') {
    return (
      <div className="border-l-4 border-rose-500 bg-rose-50/60 p-4 space-y-2">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
            <AlertCircle className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-rose-950">
              Đơn hàng cần kiểm tra hỗ trợ
            </h3>
            <p className="text-xs text-rose-800 leading-relaxed">
              Hệ thống đang ghi nhận trạng thái đặc biệt cho đơn hàng này. Bạn không cần mua lại, đội ngũ chăm sóc khách hàng sẽ xử lý ngay qua Telegram.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Case 3: PAID or PROCESSING (Not yet delivered)
  if (!isDelivered || !artifactAvailable) {
    return (
      <div className="border-l-4 border-amber-400 bg-amber-50/50 p-4 space-y-2">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 animate-spin-slow" />
          </div>
          <div className="space-y-1 flex-1">
            <h3 className="text-sm font-bold text-slate-900">
              Đã nhận thanh toán. Sản phẩm đang được chuẩn bị
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Hệ thống đang xử lý dữ liệu đơn hàng. Tệp sản phẩm sẽ sẵn sàng tải xuống tại đây ngay khi quá trình hoàn tất.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Case 4: DELIVERED & zipAvailable is true -> Download Card
  const fileLabel = `Sản phẩm của đơn ${order.publicCode}`;

  return (
    <div className="space-y-4 border-b border-slate-200/80 pb-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
        <div className="flex items-center gap-2 text-emerald-800">
          <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700">
            <Archive className="w-4 h-4" />
          </div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
            Tải sản phẩm của bạn
          </h3>
        </div>
        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
          <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
          <span>Sẵn sàng</span>
        </span>
      </div>

      {/* File Info Row */}
      <div className="py-2.5 border-b border-slate-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Archive className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-mono font-bold text-slate-900 truncate">
              {fileLabel}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              Tệp gốc hoặc gói ZIP chứa sản phẩm
            </p>
          </div>
        </div>
      </div>

      {/* Download Action */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-sm transition-all shadow-sm shadow-emerald-600/20 disabled:opacity-60 disabled:cursor-not-allowed select-none active:scale-[0.99]"
        >
          {downloading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang tải tệp...</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Tải tệp ({order.publicCode})</span>
            </>
          )}
        </button>

        {downloadError && (
          <p className="text-xs text-rose-600 bg-rose-50 border-l-4 border-rose-500 p-2.5 flex items-center gap-1.5 animate-fade-in">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
            <span>{downloadError}</span>
          </p>
        )}

        <p className="text-[11px] text-slate-400 text-center">
          Giữ riêng tệp tải về. Nếu nhận được gói ZIP, hãy giải nén để sử dụng.
        </p>
      </div>
    </div>
  );
}

