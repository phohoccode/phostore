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
  RefreshCw,
  Clock,
  Layers,
  AlertOctagon,
  ShieldCheck,
  QrCode,
  Truck,
  FileCheck2,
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
  const [syncInterval, setSyncInterval] = useState<number>(
    settings.catalogSyncIntervalMinutes || 15
  );
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(
    settings.catalogSyncAutoEnabled ?? true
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

  const handleSaveSyncSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setSettings((prev) => ({
      ...prev,
      catalogSyncIntervalMinutes: syncInterval,
      catalogSyncAutoEnabled: autoSyncEnabled,
    }));
    setToast(
      `Đã cập nhật chu kỳ đồng bộ danh mục: ${syncInterval} phút (Tự động: ${
        autoSyncEnabled ? 'Bật' : 'Tắt'
      }). (Demo local state)`
    );
    setTimeout(() => setToast(null), 3000);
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
              Nguyên tắc bảo mật thông tin (P00/P01/P02 Security Gate)
            </span>
            <p className="text-amber-800 leading-relaxed text-[11px]">
              Giao diện Dashboard Admin tuyệt đối <strong>không yêu cầu, không lưu trữ và không hiển thị</strong> các API Keys thật (Telegram Bot Token, payOS Client/Secret, SumiStore Partner Secret, Supabase Service Role). Toàn bộ bí mật được quản lý độc quyền trên máy chủ backend qua biến môi trường (.env).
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

        {/* P02 Catalog Sync Schedule Configuration (Read-only / Mock) */}
        <form
          onSubmit={handleSaveSyncSettings}
          className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-subtle space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-brand-600" />
                Cấu hình Đồng bộ Danh mục Kho (P02 Catalog Sync)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Tần suất worker tự động tải giá vốn và tồn kho mới từ SumiStore Partner API v1
              </p>
            </div>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
              Mock UI
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="sync-interval-select"
                className="block text-xs font-semibold text-slate-700"
              >
                Tần suất quét tự động
              </label>
              <select
                id="sync-interval-select"
                value={syncInterval}
                onChange={(e) => setSyncInterval(parseInt(e.target.value, 10))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white text-slate-900 focus:border-brand-500"
              >
                <option value={5}>Mỗi 5 phút (Tần suất cao)</option>
                <option value={15}>Mỗi 15 phút (Khuyến nghị)</option>
                <option value={30}>Mỗi 30 phút</option>
                <option value={60}>Mỗi 1 giờ</option>
                <option value={360}>Mỗi 6 giờ</option>
              </select>
              <p className="text-[11px] text-slate-400">
                Worker chạy tác vụ ngầm định kỳ bằng PostgreSQL worker_jobs.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700">
                Tự động đồng bộ
              </span>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setAutoSyncEnabled(!autoSyncEnabled)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    autoSyncEnabled
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {autoSyncEnabled ? 'Đang bật tự động' : 'Tạm tắt (Chỉ đồng bộ thủ công)'}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            Lưu chu kỳ đồng bộ (Demo)
          </button>
        </form>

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

        {/* P04 Telegram Stars Compliance Callout Banner */}
        <div className="p-5 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200 shadow-subtle space-y-3">
          <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
            <AlertOctagon className="w-5 h-5 text-amber-700 shrink-0" />
            <span>Chính sách Tuân thủ Nền tảng: Telegram Stars vs payOS VietQR</span>
          </div>
          <div className="space-y-1.5 text-xs text-amber-900 leading-relaxed">
            <p>
              <strong>Quy định của Telegram:</strong> Mọi hoạt động kinh doanh hàng hóa số (digital goods) hoặc dịch vụ trực tuyến diễn ra bên trong Bot / Mini App bắt buộc phải thanh toán thông qua <strong>Telegram Stars (XTR)</strong>.
            </p>
            <p>
              <strong>Trạng thái P04 hiện tại:</strong> Tính năng tạo và gửi ảnh QR payOS (VND) trực tiếp trong chat bot đang ở mức <em>Kiểm thử kỹ thuật nội bộ (Test-Only / Sandbox)</em> và bị gắn cờ <code className="bg-amber-100 font-mono px-1 py-0.5 rounded font-bold">PLATFORM_COMPLIANCE_BLOCKED</code> cho go-live thương mại. Chủ shop cần lưu ý rủi ro tài khoản bot có thể bị giới hạn nếu mở thương mại công khai trước khi có cơ chế Stars.
            </p>
          </div>
        </div>

        {/* Payment & Supplier Channels Status (P04 Enhanced) */}
        <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-subtle space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-brand-600" />
                Trạng thái Cổng Thanh toán & Tích hợp (P04 Specification)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Các cờ trạng thái chỉ đọc (Read-only flags), tuân thủ bảo mật tuyệt đối không lộ secrets
              </p>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 uppercase">
              Sandbox Test
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* Bot QR Checkout */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-brand-600" />
                  Bot QR Checkout
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                  Bật (Test-Only)
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Bot Telegram sinh ảnh mã QR payOS VietQR gửi trực tiếp vào hội thoại cho người mua.
              </p>
            </div>

            {/* payOS SDK status */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-brand-600" />
                  payOS Gateway SDK
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Đã kết nối SDK (Test)
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Client ID và API Key được đọc từ biến môi trường máy chủ backend. Không lưu ở client.
              </p>
            </div>

            {/* Webhook HMAC SHA-256 status */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  payOS Webhook Verification
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Sẵn sàng (HMAC SHA-256)
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Webhook endpoint xác thực chữ ký SHA-256 và bảo vệ khóa Idempotency chống ghi nhận kép.
              </p>
            </div>

            {/* Compliance status */}
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-950 flex items-center gap-1.5">
                  <AlertOctagon className="w-4 h-4 text-amber-700" />
                  Telegram Compliance
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-900 border border-amber-300">
                  COMPLIANCE_BLOCKED
                </span>
              </div>
              <p className="text-[11px] text-amber-900/90 leading-snug">
                Chặn mở thương mại chính thức cho đến khi bổ sung kênh Stars hoặc tách storefront web.
              </p>
            </div>
          </div>
        </div>

        {/* P05 Operational Blockers & Safety Controls (Read-Only) */}
        <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-subtle space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Truck className="w-4 h-4 text-brand-600" />
                Cờ Chặn An Toàn Vận Hành & Mua Hàng (P05 Blockers)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Các rào cản an toàn cấp kiến trúc ngăn chặn tổn thất tài chính khi chưa kiểm chứng đối tác
              </p>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 uppercase">
              Chỉ Đọc (Read-Only)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* Live Purchase Execution Blocker */}
            <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-rose-950 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-rose-600" />
                  Lệnh Gọi Mua Thật (Live Purchase)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-200 text-rose-900 border border-rose-300">
                  PURCHASE_LIVE_DISABLED
                </span>
              </div>
              <p className="text-[11px] text-rose-900/90 leading-snug">
                Lệnh gọi POST mua hàng thật sang SumiStore bị khóa tuyệt đối. Chỉ kích hoạt khi Codex triển khai BFF xác thực và hệ thống lease job an toàn.
              </p>
            </div>

            {/* Supplier Idempotency Verification Blocker */}
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-950 flex items-center gap-1.5">
                  <FileCheck2 className="w-4 h-4 text-amber-700" />
                  Idempotency Đối Tác (partner_ref)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-900 border border-amber-300">
                  CHƯA XÁC MINH
                </span>
              </div>
              <p className="text-[11px] text-amber-900/90 leading-snug">
                Cổng SumiStore Partner API v1 chưa có cam kết idempotency theo partner_ref. Cấm retry tự động khi gặp timeout để tránh trừ tiền kép.
              </p>
            </div>

            {/* Worker Execution Mode */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <RefreshCw className="w-4 h-4 text-brand-600" />
                  Chế Độ Worker Xử Lý Job
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                  WORKER_TEST_ONLY
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Worker chạy trên hàng đợi nội bộ PostgreSQL với cờ TEST_MODE; không tạo giao dịch tiền tệ thực tế.
              </p>
            </div>

            {/* Invariant Policy Statement */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Chính Sách Chống Gửi Trùng
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  DELIVERY_RETRY_ONLY
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Khi lỗi gửi tin nhắn Telegram xảy ra, chỉ cho phép thử gửi lại nội dung key đã lưu; tuyệt đối không mua lại sản phẩm mới từ nhà cung cấp.
              </p>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
