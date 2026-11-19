'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Lock, Bot, Sliders, Sun, Moon, Laptop, Check } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/Badge';
import { SettingsLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { formatShortDateTimeVi } from '@/lib/formatters';
import type {
  AdminSettingsDto,
  CatalogSupplierId,
  SupplierSalesControlDto,
  VuaviaSalesApproval,
} from '@sumistore/contracts';
import { VuaviaSalesApprovalDialog } from '@/components/VuaviaSalesApprovalDialog';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useNotifications } from '@/lib/notifications';
import { useTheme, type Theme } from '@/lib/theme-context';
import { BotContentManager } from '@/components/bot-content/BotContentManager';
import { PwaInstallSection } from '@/components/PwaInstallSection';
import { broadcastSupplierSalesChanged } from '@/lib/query-cache';

type EditableSettings = {
  salesMaintenance: boolean;
  catalogSyncIntervalSeconds: number;
  paymentEnabled: boolean;
  purchaseEnabled: boolean;
  botPollingEnabled: boolean;
};

export default function SettingsPage() {
  const { handleAuthError, user } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges } = useAdminBadges();
  const notifications = useNotifications();
  const { theme, setTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<'system' | 'bot-content'>('system');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AdminSettingsDto | null>(null);
  const [salesMaintenance, setSalesMaintenance] = useState(false);
  const [catalogInterval, setCatalogInterval] = useState(0);
  const [paymentEnabled, setPaymentEnabled] = useState(false);
  const [purchaseEnabled, setPurchaseEnabled] = useState(false);
  const [botPollingEnabled, setBotPollingEnabled] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [supplierSales, setSupplierSales] = useState<
    Partial<Record<CatalogSupplierId, SupplierSalesControlDto>>
  >({});
  const [supplierSalesMutating, setSupplierSalesMutating] = useState<CatalogSupplierId | null>(
    null,
  );
  const [vuaviaApprovalOpen, setVuaviaApprovalOpen] = useState(false);
  const [vuaviaApprovalError, setVuaviaApprovalError] = useState<string | null>(null);
  const supplierSalesLock = React.useRef(false);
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
        if (data.values) {
          setPaymentEnabled(data.values.paymentRuntimeMode !== 'disabled');
          setPurchaseEnabled(data.values.purchaseRuntimeMode !== 'disabled');
          setBotPollingEnabled(data.values.botPollingEnabled);
        }
        const health = await Promise.allSettled([
          dataProvider.getCatalogSupplierHealth('sumistore', { signal }),
          dataProvider.getCatalogSupplierHealth('canboso', { signal }),
          dataProvider.getCatalogSupplierHealth('vuavia', { signal }),
        ]);
        if (signal?.aborted) return;
        setSupplierSales({
          sumistore: health[0].status === 'fulfilled' ? health[0].value.sales : undefined,
          canboso: health[1].status === 'fulfilled' ? health[1].value.sales : undefined,
          vuavia: health[2].status === 'fulfilled' ? health[2].value.sales : undefined,
        });
        if (health[2].status === 'fulfilled' && health[2].value.sales?.enabled)
          setVuaviaApprovalOpen(false);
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
        ? 'Chưa thể tự cập nhật. Hãy kiểm tra dịch vụ đồng bộ.'
        : schedulePending
          ? 'Đang chờ hệ thống áp dụng cấu hình mới.'
          : scheduler?.status === 'RUNNING'
            ? 'Đang đồng bộ'
            : scheduler?.status === 'IDLE'
              ? 'Sẵn sàng'
              : scheduler?.status === 'DISABLED'
                ? 'Đã tắt'
                : scheduler?.status === 'ERROR'
                  ? 'Có lỗi đồng bộ. Kiểm tra kết nối nhà cung cấp.'
                  : scheduler?.status === 'UNAVAILABLE'
                    ? 'Chưa thể tự cập nhật. Hãy kiểm tra kết nối nhà cung cấp và dịch vụ đồng bộ.'
                    : 'Chưa xác định';
  const persistSettings = async (patch: Partial<EditableSettings>) => {
    if (saveLock.current) return;
    const previous: EditableSettings = {
      salesMaintenance,
      catalogSyncIntervalSeconds: catalogInterval,
      paymentEnabled,
      purchaseEnabled,
      botPollingEnabled,
    };
    const next = { ...previous, ...patch };
    saveLock.current = true;
    setIsSaving(true);
    setSalesMaintenance(next.salesMaintenance);
    setCatalogInterval(next.catalogSyncIntervalSeconds);
    setPaymentEnabled(next.paymentEnabled);
    setPurchaseEnabled(next.purchaseEnabled);
    setBotPollingEnabled(next.botPollingEnabled);
    try {
      const updated = await dataProvider.updateSettings({
        salesMaintenance: next.salesMaintenance,
        ...patch,
      });
      setSettings(updated);
      setSalesMaintenance(Boolean(updated.values?.salesMaintenance));
      setCatalogInterval(updated.values?.catalogSyncIntervalSeconds ?? 0);
      setPaymentEnabled(updated.values?.paymentRuntimeMode !== 'disabled');
      setPurchaseEnabled(updated.values?.purchaseRuntimeMode !== 'disabled');
      setBotPollingEnabled(Boolean(updated.values?.botPollingEnabled));
      if (patch.paymentEnabled !== undefined || patch.purchaseEnabled !== undefined) {
        notifications.warning(
          'Đã lưu cấu hình, chờ áp dụng',
          patch.purchaseEnabled !== undefined
            ? 'Khởi động lại API, Bot và Worker để áp dụng cấu hình nhập hàng cho Telegram và website.'
            : 'Khởi động lại API và Bot để áp dụng cấu hình thanh toán cho Telegram và website.',
        );
      } else {
        notifications.success('settingsSave');
      }
    } catch (err) {
      setSalesMaintenance(previous.salesMaintenance);
      setCatalogInterval(previous.catalogSyncIntervalSeconds);
      setPaymentEnabled(previous.paymentEnabled);
      setPurchaseEnabled(previous.purchaseEnabled);
      setBotPollingEnabled(previous.botPollingEnabled);
      if (handleAuthError(err)) return;
      notifications.error(err, 'settingsSave');
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  const renderSettingSwitch = (
    checked: boolean,
    onChange: () => void,
    label: string,
    disabled = false,
  ) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-brand-500' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );

  const toggleSupplierSales = async (
    supplierId: CatalogSupplierId,
    approval?: VuaviaSalesApproval,
  ) => {
    const current = supplierSales[supplierId];
    if (!current || supplierSalesLock.current) return;
    if (supplierId === 'vuavia' && !current.enabled && current.approvalRequired && !approval) {
      setVuaviaApprovalError(null);
      setVuaviaApprovalOpen(true);
      return;
    }
    if (!current.enabled && !current.runtimePurchaseEnabled) {
      notifications.error(
        { code: `${supplierId.toUpperCase()}_PURCHASE_RUNTIME_DISABLED` },
        'supplierSales',
      );
      return;
    }
    supplierSalesLock.current = true;
    if (supplierId === 'vuavia') setVuaviaApprovalError(null);
    setSupplierSalesMutating(supplierId);
    try {
      const updated = await dataProvider.setSupplierSalesEnabled(
        supplierId,
        !current.enabled,
        undefined,
        approval,
      );
      setSupplierSales((previous) => ({ ...previous, [supplierId]: updated }));
      broadcastSupplierSalesChanged(supplierId, updated.enabled);
      notifications.success('supplierSales');
      if (supplierId === 'vuavia') setVuaviaApprovalOpen(false);
      await refreshBadges({ force: true });
    } catch (err) {
      if (!handleAuthError(err)) notifications.error(err, 'supplierSales');
      if (supplierId === 'vuavia') setVuaviaApprovalError(friendlyError(err));
      if (supplierId === 'vuavia') await fetchSettings();
    } finally {
      supplierSalesLock.current = false;
      setSupplierSalesMutating(null);
    }
  };

  const renderSupplierSwitch = (supplierId: CatalogSupplierId, label: string) => {
    const status = supplierSales[supplierId];
    const disabled =
      !status ||
      supplierSalesMutating !== null ||
      isSaving ||
      (supplierId === 'vuavia' && !status.enabled && user?.role !== 'OWNER') ||
      (!status.enabled && !status.runtimePurchaseEnabled);
    return (
      <div className="flex items-center justify-end gap-3 shrink-0">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {status
            ? status.enabled
              ? `${status.enabledOfferCount} sản phẩm đang bán`
              : 'Đang tắt'
            : 'Chưa tải trạng thái'}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(status?.enabled)}
          aria-busy={supplierSalesMutating === supplierId}
          aria-label={`Bật tắt bán ${label}`}
          title={
            supplierId === 'vuavia' && !status?.enabled && user?.role !== 'OWNER'
              ? 'Chỉ chủ cửa hàng được bật nguồn Vuavia'
              : !status?.runtimePurchaseEnabled && !status?.enabled
                ? 'Tính năng nhập hàng chưa được bật'
                : undefined
          }
          onClick={() => void toggleSupplierSales(supplierId)}
          disabled={disabled}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
            status?.enabled ? 'bg-brand-500' : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
              status?.enabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
    );
  };

  return (
    <AdminShell
      title={activeTab === 'system' ? 'Cài đặt cửa hàng' : 'Nội dung Bot Telegram'}
      isLoading={activeTab === 'system' ? isLoading : false}
    >
      <div className="max-w-6xl space-y-5 mx-auto">
        <PageHeader
          title="Cài đặt cửa hàng"
          subtitle="Quản lý nhận đơn, thanh toán và việc cập nhật sản phẩm của cửa hàng"
          badge={
            activeTab === 'system' && flags ? (
              <StatusBadge tone={flags.salesMaintenance ? 'warning' : 'success'}>
                {flags.salesMaintenance ? 'Đang tạm dừng nhận đơn' : 'Đang hoạt động'}
              </StatusBadge>
            ) : undefined
          }
          actions={
            activeTab === 'system' ? (
              <button
                type="button"
                onClick={() => {
                  void fetchSettings();
                  void refreshBadges({ force: true });
                }}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-xs disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isLoading ? 'animate-spin' : ''}`}
                />
                <span>Làm mới</span>
              </button>
            ) : undefined
          }
        />

        {/* Settings Navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors -mb-px ${
              activeTab === 'system'
                ? 'border-brand-500 text-brand-700 dark:text-brand-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Cài đặt chung</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bot-content')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors -mb-px ${
              activeTab === 'bot-content'
                ? 'border-brand-500 text-brand-700 dark:text-brand-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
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

            {/* Saved operational settings and their application scope */}
            {!isLoading && !error && flags && (
              <div className="space-y-5">
                {/* Notice */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-3">
                  <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Cấu hình đã lưu
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Các công tắc thể hiện thiết lập đã lưu, không xác nhận trạng thái dịch vụ đang
                      chạy. Nếu chưa từng chỉnh, hệ thống dùng thiết lập mặc định.
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Thanh toán áp dụng sau khi khởi động lại API và Bot; nhập hàng cần khởi động
                      lại API, Bot và Worker. Phạm vi và thời điểm áp dụng được ghi ở từng mục.
                    </p>
                  </div>
                </div>

                {/* Core Feature Flags Grid */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {/* Sales Maintenance */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Tạm dừng nhận đơn
                        </span>
                        <StatusBadge tone="info">Bot + Website</StatusBadge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Áp dụng ngay cho đơn mới trên Telegram và website. Không hủy đơn đã tạo;
                        khách vẫn xem được sản phẩm và tra cứu đơn cũ.
                      </p>
                    </div>

                    {renderSettingSwitch(
                      salesMaintenance,
                      () => void persistSettings({ salesMaintenance: !salesMaintenance }),
                      'Bật tắt tạm dừng nhận đơn',
                      isSaving,
                    )}
                  </div>

                  {/* Live Purchase Enabled */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Nhập hàng khi có đơn
                        </span>
                        <StatusBadge tone="info">Bot + Website</StatusBadge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Cho phép mua hàng từ nhà cung cấp và tạo đơn mới. Khi tắt, đơn cũ vẫn tra
                        cứu được; việc mua và giao hàng tự động tạm dừng sau khi khởi động lại API,
                        Bot và Worker.
                      </p>
                    </div>
                    {renderSettingSwitch(
                      purchaseEnabled,
                      () => void persistSettings({ purchaseEnabled: !purchaseEnabled }),
                      'Bật tắt nhập hàng khi có đơn',
                      isSaving,
                    )}
                  </div>

                  <div className="p-4 sm:p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Bán nguồn SumiStore
                        </span>
                        <StatusBadge tone="info">Bot + Website</StatusBadge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Bật hoặc tắt nguồn SumiStore cho cả hai kênh. Áp dụng ở lần tải sản phẩm
                        hoặc kiểm tra đặt hàng tiếp theo.
                      </p>
                    </div>
                    {renderSupplierSwitch('sumistore', 'SumiStore')}
                  </div>

                  <div className="p-4 sm:p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Bán nguồn CanBoSo
                        </span>
                        <StatusBadge tone="info">Bot + Website</StatusBadge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Bật hoặc tắt nguồn CanBoSo cho cả hai kênh. Kiểm tra điều kiện trước khi mở;
                        áp dụng ở lần tải sản phẩm hoặc kiểm tra đặt hàng tiếp theo.
                      </p>
                    </div>
                    {renderSupplierSwitch('canboso', 'CanBoSo')}
                  </div>

                  {/* payOS Live Enabled */}
                  <div className="p-4 sm:p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Bán nguồn Vuavia
                        </span>
                        <StatusBadge tone="info">Bot + Website</StatusBadge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Bật hoặc tắt bán Vuavia cho cả hai kênh. Lần đầu cần chủ cửa hàng xác nhận
                        đơn vị tiền và phê duyệt mua thật. Sản phẩm vẫn dùng giá bán và trạng thái
                        đăng do bạn thiết lập.
                      </p>
                    </div>
                    {renderSupplierSwitch('vuavia', 'Vuavia')}
                  </div>
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Thanh toán trực tuyến
                        </span>
                        <StatusBadge tone="info">Bot + Website</StatusBadge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Điều khiển thanh toán payOS chung cho Telegram và website. Cấu hình đã lưu
                        áp dụng sau khi khởi động lại API và Bot.
                      </p>
                    </div>
                    {renderSettingSwitch(
                      paymentEnabled,
                      () => void persistSettings({ paymentEnabled: !paymentEnabled }),
                      'Bật tắt thanh toán trực tuyến',
                      isSaving,
                    )}
                  </div>

                  {/* Bot Polling */}
                  <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Nhận tin nhắn Telegram
                        </span>
                        <StatusBadge tone="info">Chỉ Bot Telegram</StatusBadge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Cho phép Bot nhận tin nhắn và nút bấm của khách. Áp dụng ở vòng nhận tin
                        tiếp theo; website không bị ảnh hưởng. Dịch vụ Bot phải được bật nhận tin
                        trong cấu hình triển khai.
                      </p>
                    </div>
                    {renderSettingSwitch(
                      botPollingEnabled,
                      () => void persistSettings({ botPollingEnabled: !botPollingEnabled }),
                      'Bật tắt nhận tin nhắn Telegram',
                      isSaving,
                    )}
                  </div>

                  {/* Timing & Freshness Parameters */}
                  <div className="p-4 sm:p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Tần suất cập nhật SumiStore
                        </span>
                        <StatusBadge tone="info">Bot + Website</StatusBadge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Lịch cập nhật giá và tồn kho SumiStore dùng chung cho hai kênh. Tự nhận thay
                        đổi sau khoảng 10 giây. CanBoSo cập nhật riêng khoảng 60 giây/lần, kể cả khi
                        tắt tự động SumiStore. Vuavia cũng cập nhật riêng khoảng 60 giây/lần.
                      </p>
                    </div>
                    <select
                      aria-label="Tần suất cập nhật SumiStore"
                      value={catalogInterval}
                      onChange={(event) =>
                        void persistSettings({
                          catalogSyncIntervalSeconds: Number(event.target.value),
                        })
                      }
                      disabled={isSaving}
                      className="h-9 font-semibold text-xs text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <option value={0}>Tắt tự động SumiStore</option>
                      <option value={300}>Mỗi 5 phút</option>
                      <option value={600}>Mỗi 10 phút</option>
                      <option value={900}>Mỗi 15 phút</option>
                      <option value={1800}>Mỗi 30 phút</option>
                      <option value={3600}>Mỗi 60 phút</option>
                    </select>
                  </div>

                  {/* Supplier Data Max Age */}
                  <div
                    className="p-3 sm:px-4.5 sm:pb-4 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1 bg-slate-50/50 dark:bg-slate-800/40"
                    aria-label="Trạng thái tự đồng bộ"
                  >
                    <span>
                      Trạng thái cập nhật:{' '}
                      <strong className="text-slate-700 dark:text-slate-300">
                        {schedulerText}
                      </strong>
                    </span>
                    {scheduler?.lastSuccessAt && (
                      <span className="tabular-nums">
                        Thành công gần nhất: {formatShortDateTimeVi(scheduler.lastSuccessAt)}
                      </span>
                    )}
                    {scheduler?.lastRunStatus && (
                      <span>
                        Kết quả lần cuối:{' '}
                        <strong className="text-slate-700 dark:text-slate-300">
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
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Thời gian giữ dữ liệu sản phẩm
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Sau khoảng thời gian này, hệ thống sẽ yêu cầu cập nhật lại giá và số lượng.
                      </p>
                    </div>
                    <div className="font-semibold text-xs text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-lg tabular-nums">
                      {flags.supplierDataMaxAgeSeconds} giây
                    </div>
                  </div>
                </div>

                {/* Theme Settings Card */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3.5">
                  <div className="space-y-1">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                      Giao diện
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tùy chọn chế độ sáng hoặc tối cho giao diện quản trị.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      {
                        key: 'light' as Theme,
                        label: 'Sáng',
                        desc: 'Giao diện sáng tiêu chuẩn',
                        icon: Sun,
                      },
                      {
                        key: 'dark' as Theme,
                        label: 'Tối',
                        desc: 'Giao diện tối dịu mắt ban đêm',
                        icon: Moon,
                      },
                      {
                        key: 'system' as Theme,
                        label: 'Tự động',
                        desc: 'Đồng bộ theo cấu hình thiết bị',
                        icon: Laptop,
                      },
                    ].map((item) => {
                      const active = theme === item.key;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setTheme(item.key)}
                          className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all ${
                            active
                              ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/30 ring-1 ring-brand-500'
                              : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-800/50'
                          }`}
                        >
                          <div
                            className={`p-2 rounded-lg ${active ? 'bg-brand-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span
                                className={`text-xs font-bold ${active ? 'text-brand-900 dark:text-brand-200' : 'text-slate-800 dark:text-slate-200'}`}
                              >
                                {item.label}
                              </span>
                              {active && (
                                <Check className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {item.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                    {isSaving
                      ? 'Đang cập nhật...'
                      : `Cập nhật lần cuối: ${formatShortDateTimeVi(settings.updatedAt)}`}
                  </div>
                </div>
              </div>
            )}

            {!isLoading && !error && <PwaInstallSection />}
          </>
        )}
      </div>
      {vuaviaApprovalOpen && (
        <VuaviaSalesApprovalDialog
          error={vuaviaApprovalError}
          busy={supplierSalesMutating === 'vuavia'}
          onClose={() => setVuaviaApprovalOpen(false)}
          onApprove={(approval) => toggleSupplierSales('vuavia', approval)}
        />
      )}
    </AdminShell>
  );
}
