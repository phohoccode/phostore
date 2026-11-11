'use client';

import React, { useState } from 'react';
import { Clock, Copy, Check, CheckCircle2, Circle } from 'lucide-react';
import { CustomerOrderWebView } from '@sumistore/contracts';
import {
  CUSTOMER_STATUS_META,
  formatIctDateTime,
} from '@/lib/customer/formatters';

interface OrderStatusBannerProps {
  order: CustomerOrderWebView;
}

export function OrderStatusBanner({ order }: OrderStatusBannerProps) {
  const [copied, setCopied] = useState(false);
  const meta = CUSTOMER_STATUS_META[order.status] || {
    label: order.statusLabel || order.status,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    step: 1,
    stepDescription: 'Đang ghi nhận trạng thái đơn hàng.',
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(order.publicCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API blocked
    }
  };

  // Determine steps:
  // Step 1: Thanh toán (completed for PAID, PROCESSING, DELIVERED)
  // Step 2: Chuẩn bị sản phẩm (active for PAID, PROCESSING; completed for DELIVERED)
  // Step 3: Đã giao (completed for DELIVERED)
  const isPaidOrBeyond = ['PAID', 'PROCESSING', 'DELIVERED'].includes(order.status);
  const isProcessingOrBeyond = ['PROCESSING', 'DELIVERED'].includes(order.status);
  const isDelivered = order.status === 'DELIVERED';
  const isExpired = ['EXPIRED', 'CANCELED', 'CANCELING'].includes(order.status);
  const isAttention = order.status === 'ATTENTION';

  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-4 sm:p-5 space-y-4">
      {/* Top Row: Public Code, Date, Status Chip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              {order.publicCode}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              title="Sao chép mã đơn"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors active:scale-95"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            {copied && (
              <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                Đã chép
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>Tạo lúc: {formatIctDateTime(order.createdAt)}</span>
          </p>
        </div>

        {/* Status Badge */}
        <span
          className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
          <span>{order.statusLabel || meta.label}</span>
        </span>
      </div>

      {/* 3-Step Progress Track */}
      {!isExpired && !isAttention && (
        <div className="pt-1">
          <div className="grid grid-cols-3 gap-2 relative">
            {/* Step 1: Thanh toán */}
            <div className="flex flex-col items-center text-center space-y-1.5">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  isPaidOrBeyond
                    ? 'bg-brand-500 text-white'
                    : 'bg-amber-100 text-amber-800 border border-amber-300'
                }`}
              >
                {isPaidOrBeyond ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  '1'
                )}
              </div>
              <span
                className={`text-[11px] font-medium leading-tight ${
                  isPaidOrBeyond ? 'text-slate-800' : 'text-amber-800'
                }`}
              >
                Thanh toán
              </span>
            </div>

            {/* Step 2: Chuẩn bị sản phẩm */}
            <div className="flex flex-col items-center text-center space-y-1.5">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  isDelivered
                    ? 'bg-brand-500 text-white'
                    : isProcessingOrBeyond
                    ? 'bg-brand-100 text-brand-800 border border-brand-300 animate-pulse'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                {isDelivered ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  '2'
                )}
              </div>
              <span
                className={`text-[11px] font-medium leading-tight ${
                  isDelivered
                    ? 'text-slate-800'
                    : isProcessingOrBeyond
                    ? 'text-brand-700 font-semibold'
                    : 'text-slate-400'
                }`}
              >
                Chuẩn bị sản phẩm
              </span>
            </div>

            {/* Step 3: Đã giao */}
            <div className="flex flex-col items-center text-center space-y-1.5">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  isDelivered
                    ? 'bg-brand-500 text-white'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                {isDelivered ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  '3'
                )}
              </div>
              <span
                className={`text-[11px] font-medium leading-tight ${
                  isDelivered
                    ? 'text-emerald-700 font-semibold'
                    : 'text-slate-400'
                }`}
              >
                Đã giao
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Contextual Description */}
      <p className="text-xs text-slate-600 bg-slate-50/80 p-2.5 rounded-xl border border-slate-100 leading-relaxed">
        {meta.stepDescription}
      </p>
    </div>
  );
}

