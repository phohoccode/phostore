'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, CheckCircle2, XCircle, AlertTriangle, Lock, Bot, Sliders } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { SettingsLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { formatShortDateTimeVi } from '@/lib/formatters';
import type { AdminSettingsDto } from '@sumistore/contracts';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { BotContentManager } from '@/components/bot-content/BotContentManager';
import { PwaInstallSection } from '@/components/PwaInstallSection';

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
      <div className="max-w-6xl space-y-5 mx-auto">
        <PageHeader
          title="Cài đặt & Cấu hình"
          subtitle="Quản lý tham số hệ thống runtime và nội dung thông điệp bot Telegram"
          badge={
            activeTab === 'system' && flags
              ? flags.salesMaintenance
                ? 'Đang bảo trì bán hàng'
                : 'Bán hàng hoạt động'
              : undefined
          }
          actions={
            activeTab === 'system' ? (
              <button
                type="button"
                onClick={() => fetchSettings()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`}
                />
                <span>Làm mới</span>
              </button>
            ) : undefined
          }
        />

        {/* Settings Navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors -mb-px ${
              activeTab === 'system'
                ? 'border-brand-500 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Tham số Hệ thống</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bot-content')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors -mb-px ${
              activeTab === 'bot-content'
                ? 'border-brand-500 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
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
              <div className="space-y-5">
                {/* Notice */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-3">
                  <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-slate-800">Bảo mật cấu hình</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Khóa bí mật không hiển thị tại giao diện này. Cấu hình bên dưới phản ánh máy chủ hiện tại.
                    </p>
                  </div>
                </div>

                {/* Core Feature Flags Grid */}
                <div className="rounded-xl bg-white border border-slate-200 shadow-xs divide-y divide-slate-100 overflow-hidden">
                  {/* Sales Enabled */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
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
                    <div className="shrink-0">
                      {flags.paymentRuntimeMode === 'test' ||
                      flags.paymentRuntimeMode === 'live' ? (
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Đang bật</span>
                        </span>
                      ) : (
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Đang tắt</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Sales Maintenance */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Chế độ Bảo trì Bán hàng
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">Tạm dừng tạo đơn và thanh toán mới trên Bot.</p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={salesMaintenance}
                      onClick={() => setSalesMaintenance((value) => !value)}
                      disabled={isSaving}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-in-out focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                        salesMaintenance ? 'bg-brand-500' : 'bg-slate-300'
                      }`}
                      aria-label="Bật tắt bảo trì bán hàng"
                    >
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none inline-block h-4 w-4 shrink-0 aspect-square rounded-full bg-white shadow-xs ring-0 transition-transform duration-200 ease-in-out ${
                          salesMaintenance ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Live Purchase Enabled */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Mua sỉ thật qua SumiStore
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Gửi yêu cầu mua và trừ số dư ví SumiStore đối tác.
                      </p>
                    </div>
                    <div className="shrink-0">
                      {flags.purchaseRuntimeMode === 'live' ? (
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Đang bật</span>
                        </span>
                      ) : (
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          <Lock className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          <span>Chưa bật mua hàng thật</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* payOS Live Enabled */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Thanh toán payOS
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Thu tiền qua payOS. Hàng số trên Telegram tuân thủ chính sách Telegram Stars.
                      </p>
                    </div>
                    <div className="shrink-0">
                      {flags.paymentRuntimeMode === 'live' ? (
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Đang bật</span>
                        </span>
                      ) : (
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Chưa bật thanh toán thật</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Bot Polling */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Telegram Bot Polling
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">Lắng nghe và nhận tin nhắn Telegram.</p>
                    </div>
                    <div className="shrink-0">
                      {flags.botPollingEnabled ? (
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Đang bật</span>
                        </span>
                      ) : (
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Đang tắt</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Timing & Freshness Parameters */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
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
                      className="h-9 font-semibold text-xs text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-3 py-1.5 focus:bg-white focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 transition-all cursor-pointer disabled:opacity-50"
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
                    className="p-3 sm:px-4.5 sm:pb-4 text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1 bg-slate-50/50"
                    aria-label="Trạng thái tự đồng bộ"
                  >
                    <span>Trạng thái Worker: <strong className="text-slate-700">{schedulerText}</strong></span>
                    {scheduler?.lastSuccessAt && (
                      <span className="tabular-nums">
                        Thành công gần nhất: {formatShortDateTimeVi(scheduler.lastSuccessAt)}
                      </span>
                    )}
                    {scheduler?.lastRunStatus && (
                      <span>
                        Kết quả lần cuối:{' '}
                        <strong className="text-slate-700">
                          {scheduler.lastRunStatus === 'SUCCEEDED'
                            ? 'Thành công'
                            : scheduler.lastRunStatus === 'FAILED'
                              ? 'Có lỗi'
                              : 'Đang xử lý'}
                        </strong>
                      </span>
                    )}
                    {!schedulerStale && !schedulePending && scheduler?.nextRunAt && (
                      <span className="tabular-nums">
                        Lần tiếp theo: {formatShortDateTimeVi(scheduler.nextRunAt)}
                      </span>
                    )}
                  </div>

                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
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
                    <div className="font-semibold text-xs text-slate-800 bg-slate-100 px-3 py-1 rounded-lg tabular-nums">
                      {flags.supplierDataMaxAgeSeconds} giây
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    Cập nhật lần cuối: {formatShortDateTimeVi(settings.updatedAt)}
                  </div>

                  <button
                    type="button"
                    onClick={saveMaintenance}
                    disabled={
                      isSaving ||
                      (salesMaintenance === flags.salesMaintenance &&
                        catalogInterval === flags.catalogSyncIntervalSeconds)
                    }
                    className="h-9 px-4 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                  >
                    {isSaving ? 'Đang lưu...' : 'Lưu cấu hình'}
                  </button>
                </div>
              </div>
            )}

            {!isLoading && !error && <PwaInstallSection />}
          </>
        )}
      </div>
    </AdminShell>
  );
}
