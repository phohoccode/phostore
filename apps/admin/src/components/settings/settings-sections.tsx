'use client';

import React from 'react';
import { Check, Laptop, Moon, Sun } from 'lucide-react';
import type { CatalogSupplierId, SupplierSalesControlDto } from '@sumistore/contracts';
import { StatusBadge } from '@/components/Badge';
import { formatShortDateTimeVi } from '@/lib/formatters';
import { useTheme, type Theme } from '@/lib/theme-context';
import {
  SUPPLIER_CONFIGS,
  SYNC_INTERVAL_OPTIONS,
  type EditableSettings,
  type OperationControlItem,
  type SupplierSyncSummary,
} from '@/lib/use-admin-settings';

function SettingsSwitchControl({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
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
}

export function SettingsOperationsSection({
  controls,
  isSaving,
}: {
  controls: ReadonlyArray<OperationControlItem>;
  isSaving: boolean;
}) {
  return (
    <section aria-labelledby="settings-section-operations" className="space-y-2.5">
      <h2
        id="settings-section-operations"
        className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
      >
        Vận hành &amp; Kênh bán
      </h2>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none divide-y divide-slate-100 dark:divide-slate-800">
        {controls.map((control) => (
          <div key={control.key} className="p-4 sm:px-5 flex items-center justify-between gap-4">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {control.title}
                </span>
                <StatusBadge tone="info">{control.scope}</StatusBadge>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{control.description}</p>
            </div>
            <SettingsSwitchControl
              checked={control.checked}
              onChange={control.onToggle}
              label={control.ariaLabel}
              disabled={isSaving}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

export function SettingsSuppliersSection({
  userRole,
  enabledSupplierCount,
  supplierIntervals,
  supplierSales,
  supplierSalesMutating,
  isSaving,
  getSupplierSyncSummary,
  onPersistSettings,
  onToggleSupplierSales,
}: {
  userRole: string | undefined;
  enabledSupplierCount: number;
  supplierIntervals: Partial<Record<CatalogSupplierId, number>>;
  supplierSales: Partial<Record<CatalogSupplierId, SupplierSalesControlDto>>;
  supplierSalesMutating: CatalogSupplierId | null;
  isSaving: boolean;
  getSupplierSyncSummary: (
    supplierId: CatalogSupplierId,
    intervalSeconds: number,
  ) => SupplierSyncSummary;
  onPersistSettings: (patch: Partial<EditableSettings>) => Promise<void>;
  onToggleSupplierSales: (supplierId: CatalogSupplierId) => Promise<void>;
}) {
  return (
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
          const intervalValue = supplierIntervals[supplier.id] ?? supplier.defaultIntervalSeconds;
          const syncSummary = getSupplierSyncSummary(supplier.id, intervalValue);
          const hasCustomOption =
            intervalValue !== 0 &&
            !SYNC_INTERVAL_OPTIONS.some((opt) => opt.seconds === intervalValue);
          const toggleDisabled =
            !status ||
            supplierSalesMutating !== null ||
            isSaving ||
            (supplier.id === 'vuavia' && !status.enabled && userRole !== 'OWNER') ||
            (!status.enabled && !status.runtimePurchaseEnabled);

          return (
            <div
              key={supplier.id}
              className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              {/* Supplier details + scheduler status sub-text */}
              <div className={`flex-1 min-w-0 space-y-1 transition-opacity ${isOff ? 'opacity-60' : ''}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {supplier.name}
                  </span>
                  <StatusBadge tone="info">Bot + Website</StatusBadge>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{supplier.description}</p>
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
                    <span>Thành công gần nhất: {formatShortDateTimeVi(syncSummary.lastSuccessAt)}</span>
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
                    <span>Lần tiếp theo: {formatShortDateTimeVi(syncSummary.nextRunAt)}</span>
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
                      void onPersistSettings({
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
                    {hasCustomOption && <option value={intervalValue}>Mỗi {intervalValue} giây</option>}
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
                      supplier.id === 'vuavia' && !status?.enabled && userRole !== 'OWNER'
                        ? 'Chỉ chủ cửa hàng được bật nguồn Vuavia'
                        : !status?.runtimePurchaseEnabled && !status?.enabled
                          ? 'Tính năng nhập hàng chưa được bật'
                          : undefined
                    }
                    onClick={() => void onToggleSupplierSales(supplier.id)}
                    disabled={toggleDisabled}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-none transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      status?.enabled ? 'bg-brand-500' : 'bg-slate-300 dark:bg-slate-700'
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
  );
}

export function SettingsCacheSection({ maxAgeSeconds }: { maxAgeSeconds: number }) {
  return (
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
              Sau khoảng thời gian này, hệ thống sẽ yêu cầu cập nhật lại giá và số lượng.
            </p>
          </div>
          <div className="inline-flex h-9 items-center self-start sm:self-auto rounded-none border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap shrink-0">
            {maxAgeSeconds} giây
          </div>
        </div>
      </div>
    </section>
  );
}

const THEME_OPTIONS = [
  { key: 'light' as Theme, label: 'Sáng', desc: 'Giao diện sáng tiêu chuẩn', icon: Sun },
  { key: 'dark' as Theme, label: 'Tối', desc: 'Giao diện tối dịu mắt ban đêm', icon: Moon },
  {
    key: 'system' as Theme,
    label: 'Tự động',
    desc: 'Đồng bộ theo cấu hình thiết bị',
    icon: Laptop,
  },
] as const;

export function SettingsThemeSection() {
  const { theme, setTheme } = useTheme();
  return (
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
        {THEME_OPTIONS.map((item) => {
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
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
