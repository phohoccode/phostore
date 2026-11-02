'use client';

import React, { useState } from 'react';
import {
  Settings,
  Shield,
  Bot,
  Power,
  Sliders,
  CreditCard,
  Lock,
  Sparkles,
  Info,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { BotHealthBadge } from '@/components/StatusBadge';
import { INITIAL_SETTINGS } from '@/lib/mock-dashboard';
import { formatCurrencyVnd, formatDateTimeVi } from '@/lib/formatters';
import { AdminSettings } from '@/types/dashboard-view';

export default function SettingsPage() {
  const [settings, setSettings] = useState<AdminSettings>(INITIAL_SETTINGS);
  const [thresholdInput, setThresholdInput] = useState<string>(
    settings.lowBalanceAlertThresholdVnd.toString()
  );
  const [toast, setToast] = useState<string | null>(null);

  const handleToggleSalesPause = () => {
    const nextVal = !settings.isBotSalesPaused;
    setSettings((prev) => ({ ...prev, isBotSalesPaused: nextVal }));
    setToast(
      nextVal
        ? 'Đã bật tạm dừng bán toàn bot (Chỉ áp dụng bộ nhớ demo UI).'
        : 'Đã mở bán lại bình thường trên bot (Chỉ áp dụng bộ nhớ demo UI).'
    );
    setTimeout(() => setToast(null), 3000);
  };

  const handleSaveThreshold = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(thresholdInput.replace(/\D/g, ''), 10);
    if (!isNaN(val) && val >= 0) {
      setSettings((prev) => ({ ...prev, lowBalanceAlertThresholdVnd: val }));
      setToast(`Đã lưu ngưỡng cảnh báo mới: ${formatCurrencyVnd(val)} (Demo local state).`);
      setTimeout(() => setToast(null), 3000);
    }
  };

  return (
    <AdminShell
      title="Cài đặt Hệ thống"
      subtitle="Thiết lập tham số hoạt động bot, ngưỡng cảnh báo và trạng thái kết nối"
    >
      <div className="max-w-4xl space-y-6">
        {/* Toast Feedback */}
        {toast && (
          <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-800 flex items-center justify-between shadow-xs animate-fade-in">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-brand-600" />
              <span>{toast}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-brand-600 hover:text-brand-800 text-xs font-semibold"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Security Warning Banner */}
        <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-300 ring-1 ring-amber-200 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <span className="font-bold text-amber-950">
              Nguyên tắc bảo mật thông tin (P00/P01 Security Gate)
            </span>
            <p className="text-amber-800 leading-relaxed text-[11px]">
              Giao diện Dashboard Admin tuyệt đối <strong>không yêu cầu, không lưu trữ và không hiển thị</strong> các API Keys thật (Telegram Bot Token, payOS Client/Secret, SumiStore Partner Secret, Supabase Service Role). Toàn bộ bí mật được quản lý độc quyền trên máy chủ backend của Codex qua biến môi trường (.env).
            </p>
          </div>
        </div>

        {/* Bot Operation Controls */}
        <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-subtle space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Bot className="w-4 h-4 text-brand-600" />
                Kiểm soát vận hành Telegram Bot
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Quản lý trạng thái phục vụ và công tắc khẩn cấp
              </p>
            </div>
            <BotHealthBadge status={settings.botHealth} />
          </div>

          {/* Emergency Pause Toggle */}
          <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="space-y-0.5 pr-4">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Power className="w-4 h-4 text-rose-600" />
                Tạm dừng bán hàng trên Bot (Emergency Switch)
              </div>
              <p className="text-[11px] text-slate-500">
                Khi bật tính năng này, bot sẽ hiển thị thông báo &quot;Hệ thống đang bảo trì, vui lòng quay lại sau&quot; và khóa nút đặt mua.
              </p>
            </div>

            <button
              type="button"
              onClick={handleToggleSalesPause}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors shrink-0 ${
                settings.isBotSalesPaused
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {settings.isBotSalesPaused ? 'Đang tạm dừng bán' : 'Hoạt động bình thường'}
            </button>
          </div>
        </div>

        {/* Low-Balance Alert Threshold Config */}
        <form
          onSubmit={handleSaveThreshold}
          className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-subtle space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-brand-600" />
              Cấu hình Ngưỡng Cảnh Báo Số Dư Ví
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Tự động cảnh báo trên dashboard khi ví SumiStore xuống dưới mức an toàn
            </p>
          </div>

          <div className="space-y-2 max-w-sm">
            <label
              htmlFor="threshold-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Mức số dư tối thiểu (VND)
            </label>
            <div className="relative">
              <input
                id="threshold-input"
                type="text"
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className="w-full px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:border-brand-500 transition-colors"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-semibold">
                ₫
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Định dạng hiện tại: {formatCurrencyVnd(parseInt(thresholdInput || '0', 10))}
            </p>
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            Lưu cấu hình (Demo)
          </button>
        </form>

        {/* Payment & Supplier Channels Status */}
        <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-subtle space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-brand-600" />
              Trạng thái Kênh Tích hợp (P01 Specification)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Quy định P01: Cổng thanh toán hiển thị &quot;Chưa kết nối&quot; cho đến khi Codex hoàn tất adapter
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* payOS VietQR channel */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">payOS Cổng VietQR</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200 text-slate-700">
                  Chưa kết nối
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Chờ Codex cấu hình Webhook và SDK ở giai đoạn P04. Chưa mở thanh toán thực.
              </p>
            </div>

            {/* SumiStore Partner API channel */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">SumiStore Partner API</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                  Read-Only Verified
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Chế độ đọc thử nghiệm sản phẩm / số dư. Lệnh mua POST bị chặn ở P01.
              </p>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

