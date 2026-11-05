'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { SettingsLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { formatShortDateTimeVi } from '@/lib/formatters';
import type { AdminSettingsDto } from '@sumistore/contracts';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';

export default function SettingsPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AdminSettingsDto | null>(null);
  const [salesMaintenance, setSalesMaintenance] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const fetchSettings = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await dataProvider.getSettings({ signal });
        if (signal?.aborted) return;
        setSettings(data);
        if (data.values) setSalesMaintenance(data.values.salesMaintenance);
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = err instanceof Error ? err.message : 'Không thể tải cấu hình hệ thống. Thử lại.';
        setError(message);
        setIsLoading(false);
      }
    },
    [dataProvider, handleAuthError]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchSettings(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchSettings]);

  const flags = settings?.values;
  const saveMaintenance = async () => {
    setIsSaving(true);
    setSaveMessage(null);
    try {
      const updated = await dataProvider.updateSettings({ salesMaintenance });
      setSettings(updated);
      setSaveMessage('Đã lưu cấu hình.');
    } catch (err) {
      if (handleAuthError(err)) return;
      setSaveMessage(err instanceof Error ? err.message : 'Không thể lưu cấu hình.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AdminShell
      title="Cài đặt Hệ thống"
      subtitle="Tham số vận hành và cờ kiểm soát hoạt động hệ thống"
      isLoading={isLoading}
    >
      <div className="max-w-4xl space-y-6">
        {/* Header & Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              Cờ Vận hành & Cấu hình Runtime
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Các cờ bên dưới phản ánh cấu hình runtime hiện tại của máy chủ.
            </p>
          </div>

          <button
            type="button"
            onClick={() => fetchSettings()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>

        {/* Loading / Error States */}
        {isLoading && <SettingsLoadingSkeleton />}

        {!isLoading && error && (
          <ErrorState
            title="Không thể tải cấu hình hệ thống"
            description={error}
            onRetry={() => fetchSettings()}
          />
        )}

        {/* Read-Only Operational Settings Display */}
        {!isLoading && !error && flags && (
          <div className="space-y-6">
            {/* Notice */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex items-start gap-3">
              <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-slate-800">Chính sách Bảo mật & Tính toàn vẹn Cấu hình:</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Để đảm bảo an toàn, Dashboard Admin không hiển thị và không sửa đổi các bí mật bảo mật (API keys, Telegram bot tokens, database credentials, payOS keys).
                  Các cờ bên dưới phản ánh trạng thái runtime hiện tại của hệ thống.
                </p>
              </div>
            </div>

            {/* Core Feature Flags Grid */}
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle divide-y divide-slate-100 overflow-hidden">
              {/* Sales Enabled */}
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">Bán hàng trên Bot Telegram</span>
                    <span className="font-mono text-[10px] text-slate-400">SALES_ENABLED</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Cho phép khách hàng tạo đơn và thanh toán trên Bot Telegram.
                  </p>
                </div>
                <div>
                  {flags.salesEnabled ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Đang bật (Active)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                      <XCircle className="w-3.5 h-3.5 text-slate-400" />
                      Đang tắt (Disabled)
                    </span>
                  )}
                </div>
              </div>

              {/* Sales Maintenance */}
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">Chế độ Bảo trì Bán hàng</span>
                    <span className="font-mono text-[10px] text-slate-400">SALES_MAINTENANCE</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Khi bật, bot sẽ thông báo bảo trì và tạm dừng nhận thanh toán mới.
                  </p>
                </div>
                <div>
                  {salesMaintenance ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      Đang bảo trì
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Bình thường
                    </span>
                  )}
                </div>
                <button type="button" role="switch" aria-checked={salesMaintenance} onClick={() => setSalesMaintenance((value) => !value)} disabled={isSaving} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${salesMaintenance ? 'bg-amber-500' : 'bg-slate-300'}`} aria-label="Bật tắt bảo trì bán hàng">
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${salesMaintenance ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>

              {/* Live Purchase Enabled */}
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">Mua sỉ thật qua SumiStore</span>
                    <span className="font-mono text-[10px] text-slate-400">LIVE_PURCHASE_ENABLED</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Gửi yêu cầu mua và trừ số dư ví thật đối tác SumiStore qua API POST.
                  </p>
                </div>
                <div>
                  {flags.livePurchaseEnabled ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Bật (Live Mode)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                      <Lock className="w-3.5 h-3.5 text-rose-600" />
                      Chưa bật mua hàng thật
                    </span>
                  )}
                </div>
              </div>

              {/* payOS Live Enabled */}
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">Thanh toán payOS Live</span>
                    <span className="font-mono text-[10px] text-slate-400">PAYOS_LIVE_ENABLED</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Thu tiền thật qua tài khoản ngân hàng thật (Hiện bị chặn bởi chính sách Telegram Stars).
                  </p>
                </div>
                <div>
                  {flags.payosLiveEnabled ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Live
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      Chưa bật thanh toán thật
                    </span>
                  )}
                </div>
              </div>

              {/* Bot Polling */}
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">Telegram Bot Polling</span>
                    <span className="font-mono text-[10px] text-slate-400">BOT_POLLING_ENABLED</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Chế độ nhận tin nhắn từ Telegram qua long-polling nội bộ.
                  </p>
                </div>
                <div>
                  {flags.botPollingEnabled ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Bật
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                      <XCircle className="w-3.5 h-3.5 text-slate-400" />
                      Tắt
                    </span>
                  )}
                </div>
              </div>

              {/* Timing & Freshness Parameters */}
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">Chu kỳ Đồng bộ Danh mục</span>
                    <span className="font-mono text-[10px] text-slate-400">CATALOG_SYNC_INTERVAL_SECONDS</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Khoảng thời gian tự động đồng bộ giá và tồn kho từ đối tác SumiStore.
                  </p>
                </div>
                <div className="font-semibold text-xs text-slate-800 bg-slate-100 px-3 py-1 rounded-xl">
                  {flags.catalogSyncIntervalSeconds > 0
                    ? `${flags.catalogSyncIntervalSeconds} giây`
                    : 'Tắt tự động (Chỉ đồng bộ thủ công)'}
                </div>
              </div>

              {/* Supplier Data Max Age */}
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">Hạn Freshness Dữ liệu Đối tác</span>
                    <span className="font-mono text-[10px] text-slate-400">SUPPLIER_DATA_MAX_AGE_SECONDS</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Thời gian tối đa trước khi dữ liệu giá/tồn kho đối tác bị coi là cũ (stale).
                  </p>
                </div>
                <div className="font-semibold text-xs text-slate-800 bg-slate-100 px-3 py-1 rounded-xl">
                  {flags.supplierDataMaxAgeSeconds} giây
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              {saveMessage && <span className="text-xs text-slate-600" role="status">{saveMessage}</span>}
              <button type="button" onClick={saveMaintenance} disabled={isSaving || salesMaintenance === flags.salesMaintenance} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50">
                {isSaving ? 'Đang lưu...' : 'Lưu cấu hình'}
              </button>
            </div>

            {/* Last Updated Timestamp */}
            <div className="text-right text-[11px] text-slate-400">
              Cập nhật lần cuối: {formatShortDateTimeVi(settings.updatedAt)}
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
