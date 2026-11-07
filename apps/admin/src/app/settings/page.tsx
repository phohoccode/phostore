'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, CheckCircle2, XCircle, AlertTriangle, Lock, Bot, Sliders } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { SettingsLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { formatShortDateTimeVi } from '@/lib/formatters';
import type { AdminSettingsDto } from '@sumistore/contracts';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { BotContentManager } from '@/components/bot-content/BotContentManager';

export default function SettingsPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();

  const [activeTab, setActiveTab] = useState<'system' | 'bot-content'>('system');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AdminSettingsDto | null>(null);
  const [salesMaintenance, setSalesMaintenance] = useState(false);
  const [catalogInterval, setCatalogInterval] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const saveLock = React.useRef(false);

  // Sync tab with URL search parameter if present
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab === 'bot-content') {
        setActiveTab('bot-content');
      } else if (tab === 'system') {
        setActiveTab('system');
      }
    }
  }, []);

  const fetchSettings = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await dataProvider.getSettings({ signal });
        if (signal?.aborted) return;
        setSettings(data);
        if (data.values) setSalesMaintenance(data.values.salesMaintenance);
        if (data.values) setCatalogInterval(data.values.catalogSyncIntervalSeconds);
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      }
    },
    [dataProvider, handleAuthError],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchSettings(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchSettings]);

  const flags = settings?.values;
  const scheduler = flags?.catalogScheduler;
  const schedulerStale =
    !scheduler?.lastHeartbeatAt || Date.now() - Date.parse(scheduler.lastHeartbeatAt) > 45000;
  const schedulePending =
    Boolean(flags?.catalogSyncIntervalSeconds) &&
    scheduler?.appliedIntervalSeconds !== flags?.catalogSyncIntervalSeconds;
  const schedulerText =
    flags?.catalogSyncIntervalSeconds === 0
      ? 'Đã tắt'
      : schedulerStale && flags?.catalogSyncIntervalSeconds
        ? 'Chưa thể tự đồng bộ. Kiểm tra dịch vụ Worker.'
        : schedulePending
          ? 'Chờ Worker xác nhận cấu hình mới.'
          : scheduler?.status === 'RUNNING'
            ? 'Đang đồng bộ'
            : scheduler?.status === 'IDLE'
              ? 'Sẵn sàng'
              : scheduler?.status === 'DISABLED'
                ? 'Đã tắt'
                : scheduler?.status === 'ERROR'
                  ? 'Có lỗi đồng bộ. Kiểm tra kết nối nhà cung cấp.'
                  : scheduler?.status === 'UNAVAILABLE'
                    ? 'Chưa thể tự đồng bộ. Kiểm tra kết nối nhà cung cấp và dịch vụ Worker.'
                    : 'Chưa xác định';
  const saveMaintenance = async () => {
    if (saveLock.current) return;
    saveLock.current = true;
    setIsSaving(true);
    try {
      const updated = await dataProvider.updateSettings({
        salesMaintenance,
        catalogSyncIntervalSeconds: catalogInterval,
      });
      setSettings(updated);
      setSalesMaintenance(Boolean(updated.values?.salesMaintenance));
      setCatalogInterval(updated.values?.catalogSyncIntervalSeconds ?? 0);
      notifications.success('settingsSave');
    } catch (err) {
      if (handleAuthError(err)) return;
      notifications.error(err, 'settingsSave');
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  return (
    <AdminShell
      title={activeTab === 'system' ? 'Cài đặt Hệ thống' : 'Nội dung Bot Telegram'}
      isLoading={activeTab === 'system' ? isLoading : false}
    >
      <div className="max-w-6xl space-y-6 mx-auto">
        {/* Settings Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-1">
          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'system'
                ? 'font-bold border-b-2 border-brand-500 text-brand-600 -mb-1'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Tham số Hệ thống</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bot-content')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'bot-content'
                ? 'font-bold border-b-2 border-brand-500 text-brand-600 -mb-1'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Bot className="w-4 h-4" />
            <span>Nội dung Bot Telegram</span>
          </button>
        </div>

        {activeTab === 'bot-content' ? (
          <BotContentManager />
        ) : (
          <>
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
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`}
                />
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
                    <p className="font-semibold text-slate-800">Bảo mật cấu hình</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Khóa bí mật không hiển thị tại đây. Các trạng thái bên dưới phản ánh máy chủ
                      hiện tại.
                    </p>
                  </div>
                </div>

                {/* Core Feature Flags Grid */}
                <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle divide-y divide-slate-100 overflow-hidden">
                  {/* Sales Enabled */}
                  <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Bán hàng trên Bot Telegram
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Cho phép khách tạo đơn và thanh toán trên Bot.
                      </p>
                    </div>
                    <div>
                      {flags.paymentRuntimeMode === 'test' ||
                      flags.paymentRuntimeMode === 'live' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Đang bật
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          <XCircle className="w-3.5 h-3.5 text-slate-400" />
                          Đang tắt
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Sales Maintenance */}
                  <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Chế độ Bảo trì Bán hàng
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">Tạm dừng thanh toán mới trên Bot.</p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={salesMaintenance}
                      onClick={() => setSalesMaintenance((value) => !value)}
                      disabled={isSaving}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                        salesMaintenance ? 'bg-brand-500' : 'bg-slate-300'
                      }`}
                      aria-label="Bật tắt bảo trì bán hàng"
                    >
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none inline-block h-4 w-4 shrink-0 aspect-square rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ease-in-out ${
                          salesMaintenance ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Live Purchase Enabled */}
                  <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Mua sỉ thật qua SumiStore
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Gửi yêu cầu mua và trừ số dư ví SumiStore.
                      </p>
                    </div>
                    <div>
                      {flags.purchaseRuntimeMode === 'live' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Đang bật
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
                        <span className="text-xs font-semibold text-slate-900">
                          Thanh toán payOS
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Thu tiền qua payOS. Hàng số trên Telegram vẫn cần tuân thủ chính sách Telegram Stars.
                      </p>
                    </div>
                    <div>
                      {flags.paymentRuntimeMode === 'live' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Đang bật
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
                        <span className="text-xs font-semibold text-slate-900">
                          Telegram Bot Polling
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">Nhận tin nhắn Telegram.</p>
                    </div>
                    <div>
                      {flags.botPollingEnabled ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Đang bật
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          <XCircle className="w-3.5 h-3.5 text-slate-400" />
                          Đang tắt
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Timing & Freshness Parameters */}
                  <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Chu kỳ Đồng bộ Danh mục
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Khoảng thời gian tự động đồng bộ giá và tồn kho.
                      </p>
                    </div>
                    <select
                      aria-label="Chu kỳ tự đồng bộ danh mục"
                      value={catalogInterval}
                      onChange={(event) => setCatalogInterval(Number(event.target.value))}
                      disabled={isSaving}
                      className="font-semibold text-xs text-slate-800 bg-slate-100 hover:bg-slate-200/70 border border-slate-200 rounded-xl px-3 py-1.5 focus:bg-white focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <option value={0}>Tắt tự động</option>
                      <option value={300}>Mỗi 5 phút</option>
                      <option value={600}>Mỗi 10 phút</option>
                      <option value={900}>Mỗi 15 phút</option>
                      <option value={1800}>Mỗi 30 phút</option>
                      <option value={3600}>Mỗi 60 phút</option>
                    </select>
                  </div>

                  {/* Supplier Data Max Age */}
                  <div
                    className="p-2 sm:px-5 sm:pb-5 text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1"
                    aria-label="Trạng thái tự đồng bộ"
                  >
                    <span>Trạng thái Worker: {schedulerText}</span>
                    {scheduler?.lastSuccessAt && (
                      <span>
                        Thành công gần nhất: {formatShortDateTimeVi(scheduler.lastSuccessAt)}
                      </span>
                    )}
                    {scheduler?.lastRunStatus && (
                      <span>
                        Kết quả lần cuối:{' '}
                        {scheduler.lastRunStatus === 'SUCCEEDED'
                          ? 'Thành công'
                          : scheduler.lastRunStatus === 'FAILED'
                            ? 'Có lỗi'
                            : 'Đang xử lý'}
                      </span>
                    )}
                    {!schedulerStale && !schedulePending && scheduler?.nextRunAt && (
                      <span>Lần tiếp theo: {formatShortDateTimeVi(scheduler.nextRunAt)}</span>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Hạn Freshness Dữ liệu Đối tác
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Thời gian dữ liệu giá/tồn kho còn được xem là mới.
                      </p>
                    </div>
                    <div className="font-semibold text-xs text-slate-800 bg-slate-100 px-3 py-1 rounded-xl">
                      {flags.supplierDataMaxAgeSeconds} giây
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={saveMaintenance}
                    disabled={
                      isSaving ||
                      (salesMaintenance === flags.salesMaintenance &&
                        catalogInterval === flags.catalogSyncIntervalSeconds)
                    }
                    className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                  >
                    {isSaving ? 'Đang lưu...' : 'Lưu cấu hình'}
                  </button>
                </div>

                {/* Last Updated Timestamp */}
                <div className="text-right text-[11px] text-slate-400">
                  Cập nhật lần cuối: {formatShortDateTimeVi(settings.updatedAt)}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
