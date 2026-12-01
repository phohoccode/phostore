'use client';

import React, { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { RefreshCw } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { ErrorState } from '@/components/ErrorState';
import { OrdersLoadingSkeleton, PageHeaderSkeleton } from '@/components/LoadingSkeleton';
import {
  OrdersDeepLinkNoticeBanner,
  OrdersPageTabs,
  OrdersResolutionsToolbar,
} from '@/components/orders/orders-page-sections';
import { OrdersTable } from '@/components/OrdersTable';
import { PageHeader } from '@/components/PageHeader';
import { useOrdersPageController } from '@/lib/use-orders-page-controller';

const OrderDetailDrawer = dynamic(
  () => import('@/components/OrderDetailDrawer').then((m) => m.OrderDetailDrawer),
  { ssr: false },
);

const OrderResolutionsTable = dynamic(
  () => import('@/components/OrderResolutionsTable').then((m) => m.OrderResolutionsTable),
  { ssr: false },
);

const OrderResolutionDrawer = dynamic(
  () => import('@/components/OrderResolutionDrawer').then((m) => m.OrderResolutionDrawer),
  { ssr: false },
);

function OrdersContent() {
  const {
    activeTab,
    handleTabChange,
    deepLinkNotice,
    dismissDeepLinkNotice,
    search,
    setSearch,
    page,
    setPage,
    selectedStatus,
    selectedChannel,
    dateField,
    sortField,
    sortAsc,
    selectedResolutionStatus,
    isOverdueOnly,
    resolutionPage,
    setFilter,
    orders,
    totalCount,
    totalPages,
    isLoading,
    isRefreshing,
    error,
    fetchOrders,
    badgeAttentionCount,
    badgesLoaded,
    selectedOrder,
    drawerOpen,
    handleSelectOrder,
    handleCloseOrderDrawer,
    handleOpenResolutionFromOrder,
    resolutions,
    resolutionTotalCount,
    resolutionTotalPages,
    isResolutionLoading,
    resolutionError,
    isResolutionRefreshing,
    fetchResolutions,
    selectedResolutionId,
    setSelectedResolutionId,
    resolutionDrawerOpen,
    setResolutionDrawerOpen,
    handleCloseResolutionDrawer,
    handleResolutionUpdated,
    handleRefreshActiveTab,
    refreshBadges,
  } = useOrdersPageController();

  return (
    <AdminShell
      title="Đơn hàng"
      isLoading={activeTab === 'orders' ? isLoading : isResolutionLoading}
    >
      <div className="space-y-5">
        <PageHeader
          title="Quản lý Đơn hàng"
          subtitle="Theo dõi đơn hàng và giải quyết các trường hợp bất thường / đối soát / hoàn tiền"
          actions={
            <button
              type="button"
              onClick={handleRefreshActiveTab}
              disabled={activeTab === 'orders' ? isRefreshing : isResolutionRefreshing}
              className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${(activeTab === 'orders' ? isRefreshing : isResolutionRefreshing) ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          }
        />

        {deepLinkNotice && (
          <OrdersDeepLinkNoticeBanner
            notice={deepLinkNotice}
            onDismiss={dismissDeepLinkNotice}
          />
        )}

        <OrdersPageTabs
          activeTab={activeTab}
          isLoading={isLoading}
          totalCount={totalCount}
          resolutionTotalCount={resolutionTotalCount}
          onTabChange={handleTabChange}
        />

        {activeTab === 'orders' && (
          <div className="space-y-4 animate-fade-in">
            {error && (
              <ErrorState
                title="Không thể tải danh sách đơn hàng"
                description={error}
                onRetry={() => fetchOrders()}
              />
            )}

            {!error && (
              <div className="space-y-4">
                <OrdersTable
                  orders={orders}
                  isLoading={isLoading}
                  isFetching={isRefreshing}
                  onSelectOrder={handleSelectOrder}
                  searchValue={search}
                  onSearchChange={setSearch}
                  initialFilter={selectedStatus}
                  attentionCount={badgesLoaded ? badgeAttentionCount : undefined}
                  onStatusChange={(value) => {
                    setFilter('selectedStatus', value);
                    setPage(1);
                  }}
                  channelFilter={selectedChannel}
                  onChannelChange={(channel) => {
                    setFilter('selectedChannel', channel);
                    setPage(1);
                  }}
                  dateField={dateField}
                  onDateFieldChange={(df) => {
                    setFilter('dateField', df);
                    setPage(1);
                  }}
                  sortField={sortField}
                  sortAsc={sortAsc}
                  onSortChange={(field, asc) => {
                    setFilter('sortField', field);
                    setFilter('sortAsc', asc);
                    setPage(1);
                  }}
                  pagination={
                    orders.length > 0
                      ? {
                          page,
                          totalPages,
                          totalCount,
                          itemLabel: 'đơn',
                          onPageChange: setPage,
                        }
                      : undefined
                  }
                />
              </div>
            )}

            {selectedOrder && (
              <OrderDetailDrawer
                order={selectedOrder}
                isOpen={drawerOpen}
                onClose={handleCloseOrderDrawer}
                onOpenResolution={handleOpenResolutionFromOrder}
              />
            )}
          </div>
        )}

        {activeTab === 'resolutions' && (
          <div className="space-y-6 animate-fade-in">
            <OrdersResolutionsToolbar
              selectedResolutionStatus={selectedResolutionStatus}
              isOverdueOnly={isOverdueOnly}
              isResolutionLoading={isResolutionLoading}
              isResolutionRefreshing={isResolutionRefreshing}
              resolutionTotalCount={resolutionTotalCount}
              onStatusChange={(value) => {
                setFilter('selectedResolutionStatus', value);
                setFilter('resolutionPage', 1);
              }}
              onOverdueChange={(checked) => {
                setFilter('isOverdueOnly', checked);
                setFilter('resolutionPage', 1);
              }}
              onRefresh={() => {
                void fetchResolutions(undefined, { forceRefresh: true });
                void refreshBadges({ force: true });
              }}
            />

            {resolutionError && (
              <ErrorState
                title="Không thể tải danh sách đơn cần xử lý"
                description={resolutionError}
                onRetry={() => fetchResolutions(undefined, { forceRefresh: true })}
              />
            )}

            {!resolutionError && (
              <div className="space-y-4">
                <OrderResolutionsTable
                  items={resolutions}
                  isLoading={isResolutionLoading}
                  isFetching={isResolutionRefreshing}
                  onSelectResolution={(item) => {
                    setSelectedResolutionId(item.orderId);
                    setResolutionDrawerOpen(true);
                  }}
                  pagination={
                    resolutions.length > 0
                      ? {
                          page: resolutionPage,
                          totalPages: resolutionTotalPages,
                          totalCount: resolutionTotalCount,
                          itemLabel: 'đơn',
                          onPageChange: (value) => setFilter('resolutionPage', value),
                        }
                      : undefined
                  }
                />
              </div>
            )}
          </div>
        )}

        {resolutionDrawerOpen && (
          <OrderResolutionDrawer
            orderId={selectedResolutionId}
            isOpen={resolutionDrawerOpen}
            onClose={handleCloseResolutionDrawer}
            onResolutionUpdated={handleResolutionUpdated}
          />
        )}
      </div>
    </AdminShell>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <AdminShell title="Đơn hàng" isLoading={true}>
          <div className="space-y-5">
            <PageHeaderSkeleton actionWidths={['w-24']} />
            <OrdersLoadingSkeleton rows={8} />
          </div>
        </AdminShell>
      }
    >
      <OrdersContent />
    </Suspense>
  );
}
