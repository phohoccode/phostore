'use client';

import React from 'react';
import {
  Wallet,
  AlertTriangle,
  RotateCcw,
  Info,
  Clock,
  AlertCircle,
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
  onRefresh?: () => void;
  isRefreshing?: boolean;
  className?: string;
}

export function WalletBalanceCard({
  wallet,
  onRefresh,
  isRefreshing = false,
  className = '',
}: WalletBalanceCardProps) {
  // Freshness state with bulletproof fallback
  const freshness: BalanceFreshness =
    wallet.balanceFreshness && wallet.balanceFreshness in BALANCE_FRESHNESS_META
      ? wallet.balanceFreshness
      : 'unknown';
  const meta =
    BALANCE_FRESHNESS_META[freshness] ||
    BALANCE_FRESHNESS_META.unknown || {
      label: 'Chưa xác minh',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400',
      description: 'Chưa có thông tin cập nhật số dư đối tác',
    };

  const displayBalance =
    wallet.supplierBalanceVnd !== null
      ? wallet.supplierBalanceVnd
      : (wallet.lastKnownGoodBalanceVnd ?? null);

  const isLow = displayBalance !== null && displayBalance < wallet.lowBalanceThresholdVnd;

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
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors shadow-xs"
          >
            <RotateCcw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-brand-600' : ''}`}
            />
            {isRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra lại số dư'}
          </button>
        </div>
      </div>

      {/* Error note if in error mode */}
      {(freshness === 'error' || wallet.errorNote) && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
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
            Theo ngưỡng cảnh báo đã thiết lập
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
              Số dư hiện tại ({formatCurrencyVnd(displayBalance)}) đã giảm xuống dưới hạn mức an toàn ({formatCurrencyVnd(wallet.lowBalanceThresholdVnd)}). Khi hết tiền ký quỹ, worker mua tự động có thể không xử lý được đơn và đơn hàng phải chuyển sang chờ hoàn tiền. Vui lòng nạp tiền vào cổng đối tác SumiStore.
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
        </div>
      </div>
    </div>
  );
}
