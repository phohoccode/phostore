'use client';

import React from 'react';
import { ShoppingBag, Tag, AlertTriangle } from 'lucide-react';
import { CustomerOrderWebView } from '@sumistore/contracts';
import {
  formatCurrencyVnd,
  formatIctDateTime,
} from '@/lib/customer/formatters';

interface OrderSummaryCardProps {
  order: CustomerOrderWebView;
}

export function OrderSummaryCard({ order }: OrderSummaryCardProps) {
  const isPending = order.status === 'PENDING_PAYMENT';

  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-4 sm:p-5 space-y-4">
      <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
        <ShoppingBag className="w-4 h-4 text-brand-600" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
          Thông tin thanh toán
        </h3>
      </div>

      <div className="space-y-3">
        {/* Product Title */}
        <div>
          <h4 className="text-sm sm:text-base font-semibold text-slate-900 leading-snug line-clamp-3">
            {order.title || 'Sản phẩm số'}
          </h4>
          <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
            <span>Số lượng: <strong className="text-slate-800">{order.quantity}</strong></span>
            <span>•</span>
            <span>Đơn giá: <strong className="text-slate-800">{formatCurrencyVnd(order.unitPriceVnd)}</strong></span>
          </div>
        </div>

        {/* Total Price Box */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600">
            Tổng thanh toán:
          </span>
          <span className="text-base sm:text-lg font-bold text-brand-600">
            {formatCurrencyVnd(order.totalVnd)}
          </span>
        </div>

        {/* Expiration callout for pending payments */}
        {isPending && order.expiresAt && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Hạn hoàn tất thanh toán:</p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                {formatIctDateTime(order.expiresAt)}. Sau thời gian này, đơn hàng sẽ tự động hủy.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

