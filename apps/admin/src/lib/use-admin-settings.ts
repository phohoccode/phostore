'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
  DEFAULT_WEBSITE_MAINTENANCE_TITLE,
  type AdminSettingsDto,
  type CatalogSupplierId,
  type SupplierSalesControlDto,
  type SupplierSyncStatusDto,
  type VuaviaSalesApproval,
  type WebsiteMaintenanceConfigDto,
  type WebsiteMaintenancePatch,
} from '@sumistore/contracts';
import { useAdminBadges } from './admin-badges-context';
import { friendlyError } from './admin-feedback';
import { useAdminAuth, useAdminDataProvider } from './auth-context';
import { useNotifications } from './notifications';
import { broadcastSupplierSalesChanged } from './query-cache';

export type EditableSettings = {
  salesMaintenance: boolean;
  websiteMaintenance?: WebsiteMaintenancePatch;
  catalogSyncIntervalSeconds: number;
  supplierSyncIntervals: Partial<Record<CatalogSupplierId, number>>;
  paymentEnabled: boolean;
  purchaseEnabled: boolean;
  botPollingEnabled: boolean;
};

const DEFAULT_WEBSITE_MAINTENANCE: WebsiteMaintenanceConfigDto = {
  enabled: false,
  title: DEFAULT_WEBSITE_MAINTENANCE_TITLE,
  message: DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
  expectedEndAt: null,
};

export type OperationControlItem = {
  key: string;
  title: string;
  scope: string;
  description: string;
  checked: boolean;
  ariaLabel: string;
  onToggle: () => void;
};

export type SupplierSyncSummary = {
  label: string;
  lastSuccessAt: string | null;
  lastRunStatus: SupplierSyncStatusDto['lastRunStatus'] | null;
  nextRunAt: string | null;
};

export const SYNC_INTERVAL_OPTIONS: ReadonlyArray<{ seconds: number; label: string }> = [
  { seconds: 60, label: 'Mỗi 1 phút' },
  { seconds: 180, label: 'Mỗi 3 phút' },
  { seconds: 300, label: 'Mỗi 5 phút' },
  { seconds: 600, label: 'Mỗi 10 phút' },
  { seconds: 900, label: 'Mỗi 15 phút' },
  { seconds: 1800, label: 'Mỗi 30 phút' },
];

export const SUPPLIER_CONFIGS: ReadonlyArray<{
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
  {
    id: 'lehai',
    name: 'LeHai Premium',
    description:
      'Bật hoặc tắt nguồn LeHai Premium cho cả hai kênh. Hỗ trợ sản phẩm giao ngay, gửi email kích hoạt và gói ChatGPT Business bất đồng bộ. Sản phẩm vẫn dùng giá bán và trạng thái đăng do bạn thiết lập.',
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

/**
 * Manages Admin Settings page state: active tab URL sync, loading runtime flags
 * and supplier health snapshots, optimistic setting updates, and supplier sales toggles.
 */
export function useAdminSettingsController() {
  const { handleAuthError, user } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges } = useAdminBadges();
  const notifications = useNotifications();

  const [activeTab, setActiveTab] = useState<'system' | 'bot-content'>('system');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AdminSettingsDto | null>(null);
  const [salesMaintenance, setSalesMaintenance] = useState(false);
  const [websiteMaintenance, setWebsiteMaintenance] = useState<WebsiteMaintenanceConfigDto>(
    DEFAULT_WEBSITE_MAINTENANCE,
  );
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
  const supplierSalesLock = useRef(false);
  const saveLock = useRef(false);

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
    setWebsiteMaintenance(values.websiteMaintenance ?? DEFAULT_WEBSITE_MAINTENANCE);
    setCatalogInterval(values.catalogSyncIntervalSeconds);
    setSupplierIntervals({
      sumistore: values.catalogSyncIntervalSeconds,
      canboso: values.supplierSyncIntervals?.canboso ?? 60,
      vuavia: values.supplierSyncIntervals?.vuavia ?? 60,
      nghienai: values.supplierSyncIntervals?.nghienai ?? 60,
      lehai: values.supplierSyncIntervals?.lehai ?? 60,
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
          dataProvider.getCatalogSupplierHealth('lehai', { signal }),
        ]);
        if (signal?.aborted) return;
        setSupplierSales({
          sumistore: health[0].status === 'fulfilled' ? health[0].value.sales : undefined,
          canboso: health[1].status === 'fulfilled' ? health[1].value.sales : undefined,
          vuavia: health[2].status === 'fulfilled' ? health[2].value.sales : undefined,
          nghienai: health[3].status === 'fulfilled' ? health[3].value.sales : undefined,
          lehai: health[4].status === 'fulfilled' ? health[4].value.sales : undefined,
        });
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        setError(friendlyError(err));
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
      websiteMaintenance: { ...websiteMaintenance },
      catalogSyncIntervalSeconds: catalogInterval,
      supplierSyncIntervals: { ...supplierIntervals },
      paymentEnabled,
      purchaseEnabled,
      botPollingEnabled,
    };
    const nextWebsiteMaintenance: WebsiteMaintenanceConfigDto = patch.websiteMaintenance
      ? {
          enabled: patch.websiteMaintenance.enabled,
          title: patch.websiteMaintenance.title ?? websiteMaintenance.title,
          message: patch.websiteMaintenance.message ?? websiteMaintenance.message,
          expectedEndAt:
            patch.websiteMaintenance.expectedEndAt !== undefined
              ? patch.websiteMaintenance.expectedEndAt
              : websiteMaintenance.expectedEndAt,
        }
      : websiteMaintenance;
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
    setWebsiteMaintenance(nextWebsiteMaintenance);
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
      setWebsiteMaintenance(
        (previous.websiteMaintenance as WebsiteMaintenanceConfigDto | undefined) ??
          DEFAULT_WEBSITE_MAINTENANCE,
      );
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

  const getSupplierSyncSummary = (
    supplierId: CatalogSupplierId,
    intervalSeconds: number,
  ): SupplierSyncSummary => {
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

  const operationControls: ReadonlyArray<OperationControlItem> = [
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

  return {
    userRole: user?.role,
    activeTab,
    setActiveTab,
    isLoading,
    error,
    settings,
    flags,
    websiteMaintenance,
    isSaving,
    supplierIntervals,
    supplierSales,
    supplierSalesMutating,
    enabledSupplierCount,
    operationControls,
    fetchSettings,
    persistSettings,
    toggleSupplierSales,
    getSupplierSyncSummary,
    refreshBadges,
  };
}
