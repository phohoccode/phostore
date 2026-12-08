'use client';

import React from 'react';
import { Bot, RefreshCw, Sliders } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { StatusBadge } from '@/components/Badge';
import { BotContentManager } from '@/components/bot-content/BotContentManager';
import { ErrorState } from '@/components/ErrorState';
import { SettingsLoadingSkeleton } from '@/components/LoadingSkeleton';
import { PageHeader } from '@/components/PageHeader';
import { PwaInstallSection } from '@/components/PwaInstallSection';
import {
  SettingsCacheSection,
  SettingsOperationsSection,
  SettingsSuppliersSection,
  SettingsThemeSection,
} from '@/components/settings/settings-sections';
import { WebsiteMaintenanceSection } from '@/components/settings/WebsiteMaintenanceSection';
import { formatShortDateTimeVi } from '@/lib/formatters';
import { useAdminSettingsController } from '@/lib/use-admin-settings';

export default function SettingsPage() {
  const {
    userRole,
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
  } = useAdminSettingsController();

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
              <div className="flex flex-wrap items-center gap-1.5">
                {websiteMaintenance.enabled && (
                  <StatusBadge tone="warning">Website đang bảo trì</StatusBadge>
                )}
                <StatusBadge tone={flags.salesMaintenance ? 'warning' : 'success'}>
                  {flags.salesMaintenance ? 'Đang tạm dừng nhận đơn' : 'Đang hoạt động'}
                </StatusBadge>
              </div>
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
            {isLoading && <SettingsLoadingSkeleton />}

            {!isLoading && error && (
              <ErrorState
                title="Không thể tải cấu hình hệ thống"
                description={error}
                onRetry={() => fetchSettings()}
              />
            )}

            {!isLoading && !error && flags && settings && (
              <div className="space-y-6">
                <WebsiteMaintenanceSection
                  config={websiteMaintenance}
                  userRole={userRole}
                  isSaving={isSaving}
                  onSave={(patch) => persistSettings({ websiteMaintenance: patch })}
                />

                <SettingsOperationsSection controls={operationControls} isSaving={isSaving} />

                <SettingsSuppliersSection
                  userRole={userRole}
                  enabledSupplierCount={enabledSupplierCount}
                  supplierIntervals={supplierIntervals}
                  supplierSales={supplierSales}
                  supplierSalesMutating={supplierSalesMutating}
                  isSaving={isSaving}
                  getSupplierSyncSummary={getSupplierSyncSummary}
                  onPersistSettings={persistSettings}
                  onToggleSupplierSales={toggleSupplierSales}
                />

                <SettingsCacheSection maxAgeSeconds={flags.supplierDataMaxAgeSeconds} />

                <SettingsThemeSection />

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
