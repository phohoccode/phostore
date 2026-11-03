'use client';

import React, { useState } from 'react';
import {
  Wallet,
  AlertTriangle,
  RotateCcw,
  Info,
  Clock,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { AdminWalletInfo, BalanceFreshness } from '@/types/dashboard-view';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatRelativeTimeVi,
  BALANCE_FRESHNESS_META,
} from '@/lib/formatters';

interface WalletBalanceCardProps {
  wallet: AdminWalletInfo;
  onRefreshDemo?: (state: BalanceFreshness) => void;
  className?: string;
}

export function WalletBalanceCard({
  wallet,
  onRefreshDemo,
  className = '',
}: WalletBalanceCardProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Freshness state (defaults to 'fresh')
  const freshness: BalanceFreshness = wallet.balanceFreshness || 'fresh';
  const meta = BALANCE_FRESHNESS_META[freshness];

  // Invariant requirement: Under error, keep last known good balance instead of 0₫!
  // If never checked (null), display "Chưa xác minh", never claim 0₫!
  const hasBalance = wallet.supplierBalanceVnd !== null || (wallet.lastKnownGoodBalanceVnd !== undefined && wallet.lastKnownGoodBalanceVnd !== null);
  const displayBalance =
    wallet.supplierBalanceVnd !== null
      ? wallet.supplierBalanceVnd
      : (wallet.lastKnownGoodBalanceVnd ?? null);

  const isLow = displayBalance !== null && displayBalance < wallet.lowBalanceThresholdVnd;

  const handleTriggerRefresh = (targetState: BalanceFreshness = 'fresh') => {
    setIsRefreshing(true);
    setFeedback(null);
    setTimeout(() => {
      setIsRefreshing(false);
      if (onRefreshDemo) {
        onRefreshDemo(targetState);
      }
      if (targetState === 'error') {
        setFeedback('Mô phỏng lỗi kết nối: Giữ nguyên số dư lần kiểm tra cuối cùng, không đặt về 0 ₫.');
      } else if (targetState === 'stale') {
        setFeedback('Mô phỏng dữ liệu cũ (Stale): Đánh dấu cảnh báo thời gian kiểm tra đã quá hạn.');
      } else {
        setFeedback('Mô phỏng làm mới số dư thành công từ Partner API (Chế độ UI Demo).');
      }
      setTimeout(() => setFeedback(null), 3500);
    }, 700);
  };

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
                Ví Đối Tác SumiStore (Quỹ Mua Hàng)
              </h3>
              {/* Freshness Status Badge */}
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
                title={meta.description}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                {meta.label}
              </span>
            </div>
            <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Lần kiểm tra cuối (ICT):</span>
              <span className="font-medium text-slate-600">
                {formatDateTimeVi(wallet.supplierBalanceCheckedAt)}
              </span>
              <span className="text-[11px] text-slate-400">
                ({formatRelativeTimeVi(wallet.supplierBalanceCheckedAt)})
              </span>
            </p>
          </div>
        </div>

        {/* Action button */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleTriggerRefresh('fresh')}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors shadow-xs"
          >
            <RotateCcw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-brand-600' : ''}`}
            />
            {isRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra số dư (Demo)'}
          </button>
        </div>
      </div>

      {/* Simulator quick-switch state bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
        <span className="text-slate-500 font-medium flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-brand-600" />
          Giả lập phản hồi số dư:
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleTriggerRefresh('fresh')}
            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
              freshness === 'fresh'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Mới nhất (Fresh)
          </button>
          <button
            type="button"
            onClick={() => handleTriggerRefresh('stale')}
            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
              freshness === 'stale'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Dữ liệu cũ (Stale)
          </button>
          <button
            type="button"
            onClick={() => handleTriggerRefresh('error')}
            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
              freshness === 'error'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Mô phỏng lỗi (Error)
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-800 flex items-center gap-2 animate-fade-in">
          <Info className="w-4 h-4 text-brand-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Error note if in error mode */}
      {freshness === 'error' && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
          <div className="font-semibold flex items-center gap-1.5 text-rose-900">
            <AlertCircle className="w-4 h-4 text-rose-600" />
            Lỗi kết nối tra cứu số dư ví:
          </div>
          <p className="text-rose-700 text-[11px]">
            {wallet.errorNote ||
              'Không thể nhận phản hồi từ Partner API. Hệ thống vẫn lưu giữ giá trị số dư đã xác thực lần gần nhất để người quản trị theo dõi.'}
          </p>
        </div>
      )}

      {/* Main Balance Display */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
        <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50/80 border border-slate-100 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
              {freshness === 'error' || freshness === 'stale'
                ? 'Số dư lần kiểm tra cuối'
                : 'Số dư khả dụng hiện tại'}
            </span>
            {freshness === 'stale' && (
              <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                Dữ liệu chưa làm mới
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-2 pt-0.5">
            <span
              className={`text-3xl font-extrabold tracking-tight ${
                isLow ? 'text-amber-900' : 'text-slate-900'
              }`}
            >
              {displayBalance !== null ? formatCurrencyVnd(displayBalance) : 'Chưa xác minh'}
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
            Đủ mua ~5-10 đơn hàng tiếp theo
          </div>
          <div className="pt-2 text-[11px] text-slate-400">
            Cần nạp bổ sung trước khi số dư về 0 ₫
          </div>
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
              Số dư hiện tại ({formatCurrencyVnd(displayBalance)}) đã giảm xuống dưới hạn mức an toàn ({formatCurrencyVnd(wallet.lowBalanceThresholdVnd)}). Khi hết tiền ký quỹ, worker mua tự động sẽ báo lỗi <code>PURCHASE_FAILED</code> và đơn hàng phải chuyển sang chờ hoàn tiền. Vui lòng nạp tiền vào cổng đối tác SumiStore.
            </p>
          </div>
        </div>
      )}

      {/* Architecture Disclaimer */}
      <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div className="space-y-1 text-[11px] text-blue-800 leading-relaxed">
          <p>
            <strong>Phân định luồng tiền:</strong> Ví SumiStore là tài khoản ký quỹ nạp trước tại nhà cung cấp để bot trừ tiền khi lấy key bản quyền. Tiền khách hàng chuyển khoản qua payOS về trực tiếp tài khoản ngân hàng của bạn, <strong>không tự động chuyển</strong> sang ví SumiStore.
          </p>
          <p className="text-blue-700">
            Không tự nạp tiền qua API vì SumiStore không hỗ trợ endpoint nạp tự động.
          </p>
        </div>
      </div>
    </div>
  );
}
