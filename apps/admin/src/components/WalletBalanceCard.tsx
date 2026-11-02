'use client';

import React, { useState } from 'react';
import {
  Wallet,
  AlertTriangle,
  RotateCcw,
  Info,
  Clock,
  ArrowUpRight,
  ShieldCheck,
} from 'lucide-react';
import { AdminWalletInfo } from '@/types/dashboard-view';
import { formatCurrencyVnd, formatDateTimeVi } from '@/lib/formatters';

interface WalletBalanceCardProps {
  wallet: AdminWalletInfo;
  className?: string;
}

export function WalletBalanceCard({ wallet, className = '' }: WalletBalanceCardProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleRefreshDemo = () => {
    setIsRefreshing(true);
    setFeedback(null);
    setTimeout(() => {
      setIsRefreshing(false);
      setFeedback('Đã đồng bộ số dư giả lập từ SumiStore Partner API (Demo).');
      setTimeout(() => setFeedback(null), 3000);
    }, 800);
  };

  const isLow = (wallet.supplierBalanceVnd || 0) < wallet.lowBalanceThresholdVnd;

  return (
    <div
      className={`rounded-2xl border p-5 sm:p-6 bg-white shadow-subtle space-y-4 ${
        isLow ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200'
      } ${className}`}
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center border ${
              isLow
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-brand-50 text-brand-600 border-brand-100'
            }`}
          >
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Ví Nhà Cung Cấp SumiStore
              </h3>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                Tài khoản đối tác
              </span>
            </div>
            <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3" />
              Lần kiểm tra gần nhất: {formatDateTimeVi(wallet.supplierBalanceCheckedAt)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRefreshDemo}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
        >
          <RotateCcw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-brand-600' : ''}`} />
          {isRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra số dư (Demo)'}
        </button>
      </div>

      {feedback && (
        <div className="p-2.5 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-800">
          {feedback}
        </div>
      )}

      {/* Main Balance Display */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
        <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50/80 border border-slate-100 space-y-1">
          <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Số dư khả dụng hiện tại
          </span>
          <div className="flex items-baseline gap-2">
            <span
              className={`text-3xl font-extrabold tracking-tight ${
                isLow ? 'text-amber-900' : 'text-slate-900'
              }`}
            >
              {formatCurrencyVnd(wallet.supplierBalanceVnd)}
            </span>
            {isLow && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                Sắp hết tiền
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Ngưỡng cảnh báo tự động: {formatCurrencyVnd(wallet.lowBalanceThresholdVnd)}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100 flex flex-col justify-between">
          <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Hạn mức an toàn
          </span>
          <div className="text-sm font-semibold text-slate-700 mt-1">
            Đủ mua ~5-10 đơn hàng kế tiếp
          </div>
          <span className="text-[11px] text-slate-400 mt-2 block">
            Cần nạp thêm khi chạm mốc 500k
          </span>
        </div>
      </div>

      {/* Low-Balance Alert Banner */}
      {isLow && (
        <div className="rounded-xl p-3.5 bg-amber-50/90 border border-amber-300 text-xs text-amber-900 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-bold">
              Cảnh báo: Số dư ví SumiStore đang ở mức thấp!
            </span>
            <p className="text-amber-800 leading-relaxed text-[11px]">
              Số dư hiện tại ({formatCurrencyVnd(wallet.supplierBalanceVnd)}) đã xuống dưới mức tối thiểu an toàn ({formatCurrencyVnd(wallet.lowBalanceThresholdVnd)}). Nếu hết tiền, các đơn mua tự động tiếp theo sẽ bị chuyển sang trạng thái <code>PURCHASE_FAILED</code>. Vui lòng nạp tiền vào tài khoản đối tác SumiStore.
            </p>
          </div>
        </div>
      )}

      {/* Critical Clarification Note */}
      <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed text-[11px] text-blue-800">
          <strong>Lưu ý kiến trúc quan trọng:</strong> Ví SumiStore là quỹ tiền nạp sẵn tại nhà cung cấp để bot tự động thanh toán mua key/tài khoản. Đây <strong>hoàn toàn tách biệt</strong> với số tiền khách chuyển khoản qua payOS (tiền payOS về trực tiếp tài khoản ngân hàng của bạn).
        </p>
      </div>
    </div>
  );
}

