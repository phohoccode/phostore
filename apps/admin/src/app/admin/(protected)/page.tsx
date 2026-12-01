'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { AdminShell } from '@/components/AdminShell';
import {
  DashboardHeader,
  DashboardKpiStrip,
  DashboardQuickActions,
  DashboardRecentOrdersSection,
  DashboardSupplierWalletsSection,
} from '@/components/dashboard/dashboard-sections';
import { ErrorState } from '@/components/ErrorState';
import { DashboardLoadingSkeleton } from '@/components/LoadingSkeleton';
import { RevenueTimeline } from '@/components/RevenueTimeline';
import { useDashboardOverview } from '@/lib/use-dashboard-overview';

const OrderDetailDrawer = dynamic(
  () => import('@/components/OrderDetailDrawer').then((m) => m.OrderDetailDrawer),
  { ssr: false },
);

export default function DashboardOverviewPage() {
  const {
    isLoading,
    error,
    isRefreshing,
    ordersLoading,
    ordersError,
    walletsLoading,
    overview,
    recentOrders,
    selectedOrder,
    drawerOpen,
    setDrawerOpen,
    paymentMode,
    supplierWallets,
    displayedWallets,
    hasMoreWallets,
    operationalAlerts,
    walletAlertSummary,
    statusDetailsOpen,
    setStatusDetailsOpen,
    statusRef,
    isSystemHealthy,
    hasSystemError,
    hasSystemWarning,
    fetchData,
    handleSelectOrder,
    refreshBadges,
  } = useDashboardOverview();

  return (
    <AdminShell title="Tổng quan" isLoading={isLoading && !overview}>
      <div className="space-y-5">
        <DashboardHeader
          isLoading={isLoading}
          isRefreshing={isRefreshing}
          overview={overview}
          paymentMode={paymentMode}
          isSystemHealthy={isSystemHealthy}
          hasSystemError={hasSystemError}
          hasSystemWarning={hasSystemWarning}
          statusDetailsOpen={statusDetailsOpen}
          setStatusDetailsOpen={setStatusDetailsOpen}
          statusRef={statusRef}
          onRefresh={() => {
            void fetchData();
            void refreshBadges({ force: true });
          }}
        />

        {!overview && !error && <DashboardLoadingSkeleton />}

        {error && (
          <ErrorState
            title="Không thể tải dữ liệu tổng quan"
            description={error}
            onRetry={() => fetchData()}
          />
        )}

        {overview && (
          <>
            <DashboardKpiStrip
              overview={overview}
              outOfStockCount={operationalAlerts.outOfStockCount}
            />

            <DashboardQuickActions alerts={operationalAlerts} />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8 space-y-5">
                <RevenueTimeline
                  revenueVnd={overview.revenueVnd}
                  supplierCostVnd={overview.supplierCostVnd}
                  grossProfitVnd={overview.grossProfitVnd}
                />

                <DashboardRecentOrdersSection
                  recentOrders={recentOrders}
                  ordersLoading={ordersLoading}
                  ordersError={ordersError}
                  onRetry={() => void fetchData()}
                  onSelectOrder={handleSelectOrder}
                />
              </div>

              <DashboardSupplierWalletsSection
                totalWalletCount={supplierWallets.length}
                displayedWallets={displayedWallets}
                hasMoreWallets={hasMoreWallets}
                walletsLoading={walletsLoading}
                walletAlertSummary={walletAlertSummary}
              />
            </div>
          </>
        )}

        {selectedOrder && (
          <OrderDetailDrawer
            order={selectedOrder}
            isOpen={drawerOpen}
            onClose={() => setDrawerOpen(false)}
          />
        )}
      </div>
    </AdminShell>
  );
}
