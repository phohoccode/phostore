'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Bot, Sliders, Sun, Moon, Laptop, Check } from 'lucide-react';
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
  SupplierSyncStatusDto,
  VuaviaSalesApproval,
} from '@sumistore/contracts';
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
  supplierSyncIntervals: Partial<Record<CatalogSupplierId, number>>;
  paymentEnabled: boolean;
  purchaseEnabled: boolean;
  botPollingEnabled: boolean;
};

const SYNC_INTERVAL_OPTIONS: ReadonlyArray<{ seconds: number; label: string }> = [
  { seconds: 60, label: 'Mỗi 1 phút' },
  { seconds: 180, label: 'Mỗi 3 phút' },
  { seconds: 300, label: 'Mỗi 5 phút' },
  { seconds: 600, label: 'Mỗi 10 phút' },
  { seconds: 900, label: 'Mỗi 15 phút' },
  { seconds: 1800, label: 'Mỗi 30 phút' },
];

const SUPPLIER_CONFIGS: ReadonlyArray<{
  id: CatalogSupplierId;
  name: string;
  description: string;
  defaultIntervalSeconds: number;
}> = [
  {
    id: 'sumistore',
    name: 'SumiStore',
    description:
      'Bật hoặc tắt nguồn SumiStore cho cả hai kênh. Áp dụng ở lần tải sản phẩm hoặc kiểm tra đặt hàng tiếp theo.',
    defaultIntervalSeconds: 900,
  },
  {
    id: 'canboso',
    name: 'CanBoSo',
    description:
      'Bật hoặc tắt nguồn CanBoSo cho cả hai kênh. Kiểm tra điều kiện trước khi mở; áp dụng ở lần tải sản phẩm hoặc kiểm tra đặt hàng tiếp theo.',
    defaultIntervalSeconds: 60,
  },
  {
    id: 'vuavia',
    name: 'Vuavia',
    description:
      'Bật hoặc tắt bán Vuavia cho cả hai kênh. Lần đầu cần chủ cửa hàng xác nhận đơn vị tiền và phê duyệt mua thật. Sản phẩm vẫn dùng giá bán và trạng thái đăng do bạn thiết lập.',
    defaultIntervalSeconds: 60,
  },
  {
    id: 'nghienai',
    name: 'NghienAI',
    description:
      'Bật hoặc tắt nguồn NghienAI cho cả hai kênh. Hỗ trợ gói giao ngay, cấp theo email và nâng cấp tài khoản. Sản phẩm vẫn dùng giá bán và trạng thái đăng do bạn thiết lập.',
    defaultIntervalSeconds: 60,
  },
];

function formatSyncStatusLabel(
  status: SupplierSyncStatusDto['status'] | undefined,
  intervalSeconds: number,
): string {
  if (intervalSeconds === 0) return 'Đã tắt';
  switch (status) {
    case 'RUNNING':
      return 'Đang đồng bộ';
    case 'IDLE':
      return 'Sẵn sàng';
    case 'DISABLED':
      return 'Đã tắt';
    case 'ERROR':
      return 'Có lỗi đồng bộ. Kiểm tra kết nối nhà cung cấp.';
    case 'UNAVAILABLE':
      return 'Chưa thể tự cập nhật. Hãy kiểm tra kết nối nhà cung cấp và dịch vụ đồng bộ.';
    default:
      return 'Chưa xác định';
  }
}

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
  const [supplierIntervals, setSupplierIntervals] = useState<
    Partial<Record<CatalogSupplierId, number>>
  >({});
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

  const applySettingsValues = useCallback((dto: AdminSettingsDto) => {
    setSettings(dto);
    const values = dto.values;
    if (!values) return;
    setSalesMaintenance(values.salesMaintenance);
    setCatalogInterval(values.catalogSyncIntervalSeconds);
    setSupplierIntervals({
      sumistore: values.catalogSyncIntervalSeconds,
      canboso: values.supplierSyncIntervals?.canboso ?? 60,
      vuavia: values.supplierSyncIntervals?.vuavia ?? 60,
      nghienai: values.supplierSyncIntervals?.nghienai ?? 60,
    });
    setPaymentEnabled(values.paymentRuntimeMode !== 'disabled');
    setPurchaseEnabled(values.purchaseRuntimeMode !== 'disabled');
    setBotPollingEnabled(values.botPollingEnabled);
  }, []);

  const fetchSettings = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await dataProvider.getSettings({ signal });
        if (signal?.aborted) return;
        applySettingsValues(data);
        const health = await Promise.allSettled([
          dataProvider.getCatalogSupplierHealth('sumistore', { signal }),
          dataProvider.getCatalogSupplierHealth('canboso', { signal }),
          dataProvider.getCatalogSupplierHealth('vuavia', { signal }),
          dataProvider.getCatalogSupplierHealth('nghienai', { signal }),
        ]);
        if (signal?.aborted) return;
        setSupplierSales({
          sumistore: health[0].status === 'fulfilled' ? health[0].value.sales : undefined,
          canboso: health[1].status === 'fulfilled' ? health[1].value.sales : undefined,
          vuavia: health[2].status === 'fulfilled' ? health[2].value.sales : undefined,
          nghienai: health[3].status === 'fulfilled' ? health[3].value.sales : undefined,
        });
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      }
    },
    [applySettingsValues, dataProvider, handleAuthError],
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

  const persistSettings = async (patch: Partial<EditableSettings>) => {
    if (saveLock.current) return;
    const previous: EditableSettings = {
      salesMaintenance,
      catalogSyncIntervalSeconds: catalogInterval,
      supplierSyncIntervals: { ...supplierIntervals },
      paymentEnabled,
      purchaseEnabled,
      botPollingEnabled,
    };
    const next: EditableSettings = {
      ...previous,
      ...patch,
      supplierSyncIntervals: {
        ...previous.supplierSyncIntervals,
        ...(patch.supplierSyncIntervals ?? {}),
        ...(patch.catalogSyncIntervalSeconds !== undefined
          ? { sumistore: patch.catalogSyncIntervalSeconds }
          : {}),
      },
    };
    saveLock.current = true;
    setIsSaving(true);
    setSalesMaintenance(next.salesMaintenance);
    setCatalogInterval(next.catalogSyncIntervalSeconds);
    setSupplierIntervals(next.supplierSyncIntervals);
    setPaymentEnabled(next.paymentEnabled);
    setPurchaseEnabled(next.purchaseEnabled);
    setBotPollingEnabled(next.botPollingEnabled);
    try {
      const updated = await dataProvider.updateSettings({
        salesMaintenance: next.salesMaintenance,
        ...patch,
      });
      applySettingsValues(updated);
      if (patch.paymentEnabled !== undefined || patch.purchaseEnabled !== undefined) {
        notifications.warning(
          'Đã lưu cấu hình, chờ áp dụng',
          patch.purchaseEnabled !== undefined
            ? 'Khởi động lại hệ thống để áp dụng cấu hình nhập hàng cho Telegram và website.'
            : 'Khởi động lại hệ thống để áp dụng cấu hình thanh toán cho Telegram và website.',
        );
      } else {
        notifications.success('settingsSave');
      }
    } catch (err) {
      setSalesMaintenance(previous.salesMaintenance);
      setCatalogInterval(previous.catalogSyncIntervalSeconds);
      setSupplierIntervals(previous.supplierSyncIntervals);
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
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-none transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-brand-500' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-4 w-4 rounded-none bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );

  const toggleSupplierSales = async (supplierId: CatalogSupplierId) => {
    const current = supplierSales[supplierId];
    if (!current || supplierSalesLock.current) return;
    if (!current.enabled && !current.runtimePurchaseEnabled) {
      notifications.error(
        { code: `${supplierId.toUpperCase()}_PURCHASE_RUNTIME_DISABLED` },
        'supplierSales',
      );
      return;
    }
    supplierSalesLock.current = true;
    setSupplierSalesMutating(supplierId);
    try {
      const approval: VuaviaSalesApproval | undefined =
        supplierId === 'vuavia' && !current.enabled && current.approvalRequired
          ? {
              currency: 'VND',
              confirmedNonIdempotentPurchase: true,
              verificationReference: 'Xác nhận bật bán tự động từ Admin Dashboard',
            }
          : undefined;

      const updated = await dataProvider.setSupplierSalesEnabled(
        supplierId,
        !current.enabled,
        undefined,
        approval,
      );
      setSupplierSales((previous) => ({ ...previous, [supplierId]: updated }));
      broadcastSupplierSalesChanged(supplierId, updated.enabled);
      notifications.success('supplierSales');
      await refreshBadges({ force: true });
    } catch (err) {
      if (!handleAuthError(err)) notifications.error(err, 'supplierSales');
      if (supplierId === 'vuavia') await fetchSettings();
    } finally {
      supplierSalesLock.current = false;
      setSupplierSalesMutating(null);
    }
  };

  const getSupplierSyncSummary = (supplierId: CatalogSupplierId, intervalSeconds: number) => {
    if (supplierId === 'sumistore') {
      const label =
        intervalSeconds === 0
          ? 'Đã tắt'
          : schedulerStale && intervalSeconds
            ? 'Chưa thể tự cập nhật. Hãy kiểm tra dịch vụ đồng bộ.'
            : schedulePending
              ? 'Đang chờ hệ thống áp dụng cấu hình mới.'
              : formatSyncStatusLabel(scheduler?.status, intervalSeconds);
      return {
        label,
        lastSuccessAt: scheduler?.lastSuccessAt ?? null,
        lastRunStatus: scheduler?.lastRunStatus ?? null,
        nextRunAt: !schedulerStale && !schedulePending ? (scheduler?.nextRunAt ?? null) : null,
      };
    }

    const syncState = flags?.supplierSchedulers?.[supplierId];
    return {
      label: formatSyncStatusLabel(syncState?.status, intervalSeconds),
      lastSuccessAt: syncState?.lastSuccessAt ?? null,
      lastRunStatus: syncState?.lastRunStatus ?? null,
      nextRunAt: intervalSeconds > 0 ? (syncState?.nextRunAt ?? null) : null,
    };
  };

  const enabledSupplierCount = SUPPLIER_CONFIGS.filter(
    (supplier) => supplierSales[supplier.id]?.enabled,
  ).length;

  const operationControls: ReadonlyArray<{
    key: string;
    title: string;
    scope: string;
    description: string;
    checked: boolean;
    ariaLabel: string;
    onToggle: () => void;
  }> = [
    {
      key: 'salesMaintenance',
      title: 'Tạm dừng nhận đơn',
      scope: 'Bot + Website',
      description:
        'Áp dụng ngay cho đơn mới trên Telegram và website. Không hủy đơn đã tạo; khách vẫn xem được sản phẩm và tra cứu đơn cũ.',
      checked: salesMaintenance,
      ariaLabel: 'Bật tắt tạm dừng nhận đơn',
      onToggle: () => void persistSettings({ salesMaintenance: !salesMaintenance }),
    },
    {
      key: 'purchaseEnabled',
      title: 'Nhập hàng khi có đơn',
      scope: 'Bot + Website',
      description:
        'Cho phép mua hàng từ nhà cung cấp và tạo đơn mới. Khi tắt, đơn cũ vẫn tra cứu được; việc mua và giao hàng tự động tạm dừng sau khi khởi động lại hệ thống.',
      checked: purchaseEnabled,
      ariaLabel: 'Bật tắt nhập hàng khi có đơn',
      onToggle: () => void persistSettings({ purchaseEnabled: !purchaseEnabled }),
    },
    {
      key: 'paymentEnabled',
      title: 'Thanh toán trực tuyến',
      scope: 'Bot + Website',
      description:
        'Điều khiển thanh toán payOS chung cho Telegram và website. Cấu hình đã lưu áp dụng sau khi khởi động lại hệ thống.',
      checked: paymentEnabled,
      ariaLabel: 'Bật tắt thanh toán trực tuyến',
      onToggle: () => void persistSettings({ paymentEnabled: !paymentEnabled }),
    },
    {
      key: 'botPollingEnabled',
      title: 'Nhận tin nhắn Telegram',
      scope: 'Chỉ Bot Telegram',
      description:
        'Cho phép Bot nhận tin nhắn và nút bấm của khách. Áp dụng ở lượt nhận tin tiếp theo; website không bị ảnh hưởng (yêu cầu Bot đang được bật nhận tin).',
      checked: botPollingEnabled,
      ariaLabel: 'Bật tắt nhận tin nhắn Telegram',
      onToggle: () => void persistSettings({ botPollingEnabled: !botPollingEnabled }),
    },
  ];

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
                className="h-9 rounded-none inline-flex items-center gap-1.5 px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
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
        <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`control-tab inline-flex items-center gap-2 px-3 sm:px-4 text-xs font-semibold border-b-2 transition-colors -mb-px whitespace-nowrap shrink-0 ${
              activeTab === 'system'
                ? 'border-brand-500 text-brand-700 dark:text-brand-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Sliders className="w-4 h-4 shrink-0" />
            <span>Cài đặt chung</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bot-content')}
            className={`control-tab inline-flex items-center gap-2 px-3 sm:px-4 text-xs font-semibold border-b-2 transition-colors -mb-px whitespace-nowrap shrink-0 ${
              activeTab === 'bot-content'
                ? 'border-brand-500 text-brand-700 dark:text-brand-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Bot className="w-4 h-4 shrink-0" />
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

            {/* Saved operational settings grouped into 3 clean flat sections */}
            {!isLoading && !error && flags && (
              <div className="space-y-6">
                {/* Section 1: Operations & Sales Channels */}
                <section aria-labelledby="settings-section-operations" className="space-y-2.5">
                  <h2
                    id="settings-section-operations"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    Vận hành &amp; Kênh bán
                  </h2>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none divide-y divide-slate-100 dark:divide-slate-800">
                    {operationControls.map((control) => (
                      <div
                        key={control.key}
                        className="p-4 sm:px-5 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {control.title}
                            </span>
                            <StatusBadge tone="info">{control.scope}</StatusBadge>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {control.description}
                          </p>
                        </div>
                        {renderSettingSwitch(
                          control.checked,
                          control.onToggle,
                          control.ariaLabel,
                          isSaving,
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Section 2: Suppliers & Synchronization */}
                <section aria-labelledby="settings-section-suppliers" className="space-y-2.5 mt-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      id="settings-section-suppliers"
                      className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                    >
                      Nguồn hàng &amp; Đồng bộ
                    </h2>
                    <span className="inline-flex h-6 items-center rounded-none border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {enabledSupplierCount}/{SUPPLIER_CONFIGS.length} nguồn đang bật
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none divide-y divide-slate-100 dark:divide-slate-800">
                    {SUPPLIER_CONFIGS.map((supplier) => {
                      const status = supplierSales[supplier.id];
                      const isOff = !status?.enabled;
                      const intervalValue =
                        supplierIntervals[supplier.id] ?? supplier.defaultIntervalSeconds;
                      const syncSummary = getSupplierSyncSummary(supplier.id, intervalValue);
                      const hasCustomOption =
                        intervalValue !== 0 &&
                        !SYNC_INTERVAL_OPTIONS.some((opt) => opt.seconds === intervalValue);
                      const toggleDisabled =
                        !status ||
                        supplierSalesMutating !== null ||
                        isSaving ||
                        (supplier.id === 'vuavia' && !status.enabled && user?.role !== 'OWNER') ||
                        (!status.enabled && !status.runtimePurchaseEnabled);

                      return (
                        <div
                          key={supplier.id}
                          className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                        >
                          {/* Supplier details + scheduler status sub-text */}
                          <div
                            className={`flex-1 min-w-0 space-y-1 transition-opacity ${
                              isOff ? 'opacity-60' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {supplier.name}
                              </span>
                              <StatusBadge tone="info">Bot + Website</StatusBadge>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {supplier.description}
                            </p>
                            <div
                              className="pt-0.5 text-xs text-slate-400 dark:text-slate-500 flex flex-wrap gap-x-3 gap-y-1 tabular-nums"
                              aria-label={`Trạng thái tự đồng bộ ${supplier.name}`}
                            >
                              <span>
                                Trạng thái cập nhật:{' '}
                                <strong className="font-medium text-slate-500 dark:text-slate-400">
                                  {syncSummary.label}
                                </strong>
                              </span>
                              {syncSummary.lastSuccessAt && (
                                <span>
                                  Thành công gần nhất:{' '}
                                  {formatShortDateTimeVi(syncSummary.lastSuccessAt)}
                                </span>
                              )}
                              {syncSummary.lastRunStatus && (
                                <span>
                                  Kết quả lần cuối:{' '}
                                  <strong className="font-medium text-slate-500 dark:text-slate-400">
                                    {syncSummary.lastRunStatus === 'SUCCEEDED'
                                      ? 'Thành công'
                                      : syncSummary.lastRunStatus === 'FAILED'
                                        ? 'Có lỗi'
                                        : 'Đang xử lý'}
                                  </strong>
                                </span>
                              )}
                              {syncSummary.nextRunAt && (
                                <span>
                                  Lần tiếp theo: {formatShortDateTimeVi(syncSummary.nextRunAt)}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Aligned right controls: [Sync select] -> [Count] -> [Toggle] */}
                          <div className="w-full md:w-auto flex flex-wrap md:flex-nowrap items-center justify-between md:justify-end gap-3 shrink-0">
                            <div
                              className={`md:w-[196px] flex md:justify-end transition-opacity ${
                                isOff ? 'opacity-60' : ''
                              }`}
                            >
                              <select
                                aria-label={`Tần suất cập nhật ${supplier.name}`}
                                value={intervalValue}
                                onChange={(event) => {
                                  const nextSeconds = Number(event.target.value);
                                  void persistSettings({
                                    ...(supplier.id === 'sumistore'
                                      ? { catalogSyncIntervalSeconds: nextSeconds }
                                      : {}),
                                    supplierSyncIntervals: {
                                      [supplier.id]: nextSeconds,
                                    },
                                  });
                                }}
                                disabled={isSaving}
                                className="h-9 w-full md:w-[196px] rounded-none border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 disabled:opacity-50"
                              >
                                <option value={0}>Tắt tự động {supplier.name}</option>
                                {SYNC_INTERVAL_OPTIONS.map((opt) => (
                                  <option key={opt.seconds} value={opt.seconds}>
                                    {opt.label}
                                  </option>
                                ))}
                                {hasCustomOption && (
                                  <option value={intervalValue}>Mỗi {intervalValue} giây</option>
                                )}
                              </select>
                            </div>

                            <div className="flex items-center justify-end gap-3 ml-auto md:ml-0 shrink-0">
                              <span
                                className={`text-xs text-slate-500 dark:text-slate-400 tabular-nums md:w-[148px] text-right whitespace-nowrap transition-opacity ${
                                  isOff ? 'opacity-60' : ''
                                }`}
                              >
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
                                aria-busy={supplierSalesMutating === supplier.id}
                                aria-label={`Bật tắt bán ${supplier.name}`}
                                title={
                                  supplier.id === 'vuavia' &&
                                  !status?.enabled &&
                                  user?.role !== 'OWNER'
                                    ? 'Chỉ chủ cửa hàng được bật nguồn Vuavia'
                                    : !status?.runtimePurchaseEnabled && !status?.enabled
                                      ? 'Tính năng nhập hàng chưa được bật'
                                      : undefined
                                }
                                onClick={() => void toggleSupplierSales(supplier.id)}
                                disabled={toggleDisabled}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-none transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                  status?.enabled
                                    ? 'bg-brand-500'
                                    : 'bg-slate-300 dark:bg-slate-700'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`pointer-events-none inline-block h-4 w-4 rounded-none bg-white transition-transform ${
                                    status?.enabled ? 'translate-x-6' : 'translate-x-1'
                                  }`}
                                />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Section 3: Cache */}
                <section aria-labelledby="settings-section-cache" className="space-y-2.5 mt-6">
                  <h2
                    id="settings-section-cache"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    Bộ nhớ đệm (Cache)
                  </h2>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none divide-y divide-slate-100 dark:divide-slate-800">
                    <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 block">
                          Thời gian giữ dữ liệu sản phẩm
                        </span>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Sau khoảng thời gian này, hệ thống sẽ yêu cầu cập nhật lại giá và số
                          lượng.
                        </p>
                      </div>
                      <div className="inline-flex h-9 items-center self-start sm:self-auto rounded-none border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap shrink-0">
                        {flags.supplierDataMaxAgeSeconds} giây
                      </div>
                    </div>
                  </div>
                </section>

                {/* Theme Settings Section */}
                <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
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
                          className={`flex items-start gap-3 p-3.5 rounded-none border text-left transition-all ${
                            active
                              ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/30 ring-1 ring-brand-500'
                              : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-800/50'
                          }`}
                        >
                          <div
                            className={`p-2 rounded-none ${
                              active
                                ? 'bg-brand-500 text-white'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span
                                className={`text-xs font-bold ${
                                  active
                                    ? 'text-brand-900 dark:text-brand-200'
                                    : 'text-slate-800 dark:text-slate-200'
                                }`}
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
    </AdminShell>
  );
}
