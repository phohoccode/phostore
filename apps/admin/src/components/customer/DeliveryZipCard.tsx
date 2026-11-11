'use client';

import React, { useState } from 'react';
import { Archive, Download, Loader2, AlertCircle, ShieldCheck, Clock } from 'lucide-react';
import { CustomerOrderWebView } from '@sumistore/contracts';
import { downloadCustomerZip, fetchCustomerSession, triggerFileDownload, CustomerApiError } from '@/lib/customer/client';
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
  const canDownload = isDelivered && order.zipAvailable;

  const handleDownload = async () => {
    if (!canDownload || downloading) return;
    setDownloading(true);
    setDownloadError(null);

    try {
      let token = csrfToken;
      if (!token) {
        token = onRefreshSession ? await onRefreshSession() : await fetchCustomerSession();
      }

      const { blob, filename } = await downloadCustomerZip(order.publicCode, token);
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
      <div className="rounded-2xl bg-rose-50/70 border border-rose-200/80 p-4 sm:p-5 shadow-subtle space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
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
  if (!isDelivered || !order.zipAvailable) {
    return (
      <div className="rounded-2xl bg-brand-50/50 border border-brand-200/80 p-4 sm:p-5 shadow-subtle space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5 animate-spin-slow" />
          </div>
          <div className="space-y-1 flex-1">
            <h3 className="text-sm font-bold text-brand-950">
              Đã nhận thanh toán. Sản phẩm đang được chuẩn bị
            </h3>
            <p className="text-xs text-brand-800 leading-relaxed">
              Hệ thống đang xử lý và đóng gói dữ liệu đơn hàng. Tệp ZIP sản phẩm sẽ sẵn sàng tải xuống tại đây ngay khi quá trình hoàn tất.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Case 4: DELIVERED & zipAvailable is true -> Download Card
  const zipFileName = `SumiStore_${order.publicCode}.zip`;

  return (
    <div className="rounded-2xl bg-gradient-to-br from-white to-emerald-50/30 border border-emerald-200/90 shadow-subtle p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-emerald-100/80">
        <div className="flex items-center gap-2 text-emerald-800">
          <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700">
            <Archive className="w-4 h-4" />
          </div>
          <h3 className="text-xs font-bold uppercase tracking-wider">
            Tải sản phẩm của bạn
          </h3>
        </div>
        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
          <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
          <span>Sẵn sàng</span>
        </span>
      </div>

      {/* File Info Box */}
      <div className="p-3.5 rounded-xl bg-white border border-emerald-100 shadow-xs flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-brand-500/10 text-brand-600 flex items-center justify-center shrink-0">
            <Archive className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-mono font-bold text-slate-900 truncate">
              {zipFileName}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              Tệp nén bảo mật chứa tài khoản và hướng dẫn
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
              <span>Đang tải tệp ZIP...</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Tải file ZIP ({order.publicCode})</span>
            </>
          )}
        </button>

        {downloadError && (
          <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-2.5 flex items-center gap-1.5 animate-fade-in">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
            <span>{downloadError}</span>
          </p>
        )}

        <p className="text-[11px] text-slate-400 text-center">
          Tệp tải về được giải nén trực tiếp trên máy tính hoặc điện thoại của bạn.
        </p>
      </div>
    </div>
  );
}

