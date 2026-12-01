'use client';

import React, { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { RefreshCw } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import {
  FulfillmentDeepLinkBanner,
  FulfillmentKpiGrid,
  FulfillmentTable,
  FulfillmentToolbar,
} from '@/components/fulfillment/fulfillment-page-sections';
import {
  FulfillmentLoadingSkeleton,
  FulfillmentTableSkeleton,
  PageHeaderSkeleton,
} from '@/components/LoadingSkeleton';
import { PageHeader } from '@/components/PageHeader';
import { useFulfillmentPageController } from '@/lib/use-fulfillment-page-controller';

const FulfillmentDetailDrawer = dynamic(
  () => import('@/components/FulfillmentDetailDrawer').then((m) => m.FulfillmentDetailDrawer),
  { ssr: false },
);

function FulfillmentContent() {
  const {
    activeTab,
    statusFilter,
    channelFilter,
    searchQuery,
    setSearchQuery,
    currentPage,
    setCurrentPage,
    setFilter,
    rows,
    totalCount,
    totalPages,
    metrics,
    health,
    isLoading,
    isFetching,
    error,
    hasLoaded,
    fetchFulfillments,
    refreshBadges,
    selectedRow,
    isDrawerOpen,
    deepLinkNotice,
    dismissDeepLinkNotice,
    loadDetailById,
    handleClearFilters,
    handleCloseDrawer,
    handleFulfillmentUpdated,
  } = useFulfillmentPageController();

  return (
    <AdminShell title="Vận hành" isLoading={isLoading}>
      <div className="space-y-5">
        <PageHeader
          title="Vận hành & Giao hàng"
          subtitle="Tiến trình mua hàng nhà cung cấp và chuyển giao cho khách"
          actions={
            <button
              type="button"
              onClick={() => {
                void fetchFulfillments(undefined, { forceRefresh: true });
                void refreshBadges({ force: true });
              }}
              disabled={isLoading || isFetching}
              className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isFetching ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          }
        />

        {deepLinkNotice && (
          <FulfillmentDeepLinkBanner notice={deepLinkNotice} onDismiss={dismissDeepLinkNotice} />
        )}

        {!hasLoaded && isLoading && <FulfillmentLoadingSkeleton />}

        {!hasLoaded && !isLoading && error && (
          <ErrorState
            title="Lỗi tải dữ liệu vận hành đơn"
            description={error}
            onRetry={() => fetchFulfillments()}
          />
        )}

        {hasLoaded && (
          <>
            <FulfillmentKpiGrid metrics={metrics} health={health} />

            <FulfillmentToolbar
              activeTab={activeTab}
              statusFilter={statusFilter}
              channelFilter={channelFilter}
              searchQuery={searchQuery}
              totalCount={totalCount}
              reviewCount={metrics?.reviewCount}
              onTabChange={(tab) => {
                setFilter('activeTab', tab);
                setCurrentPage(1);
              }}
              onSearchChange={setSearchQuery}
              onStatusChange={(val) => {
                setFilter('statusFilter', val);
                setCurrentPage(1);
              }}
              onChannelChange={(channel) => {
                setFilter('channelFilter', channel);
                setCurrentPage(1);
              }}
            />

            {isLoading && rows.length === 0 ? (
              <FulfillmentTableSkeleton rows={8} />
            ) : error ? (
              <ErrorState
                title="Lỗi tải dữ liệu thực hiện đơn"
                description={error}
                onRetry={() => fetchFulfillments(undefined, { forceRefresh: true })}
              />
            ) : rows.length === 0 ? (
              <EmptyState
                title={
                  activeTab === 'reconciliation'
                    ? 'Không có đơn vận hành nào cần can thiệp.'
                    : 'Chưa có đơn phù hợp.'
                }
                actionText={
                  searchQuery.trim() || statusFilter !== 'ALL' || channelFilter !== 'ALL'
                    ? 'Xóa bộ lọc'
                    : undefined
                }
                onAction={handleClearFilters}
              />
            ) : (
              <FulfillmentTable
                rows={rows}
                isFetching={isFetching}
                currentPage={currentPage}
                totalPages={totalPages}
                totalCount={totalCount}
                onSelectRow={(r) => void loadDetailById(r.orderId, r)}
                onPageChange={setCurrentPage}
              />
            )}
          </>
        )}

        {selectedRow && (
          <FulfillmentDetailDrawer
            fulfillment={selectedRow}
            isOpen={isDrawerOpen}
            onClose={handleCloseDrawer}
            onRetryDetail={(id) => loadDetailById(id, selectedRow)}
            onFulfillmentUpdated={handleFulfillmentUpdated}
          />
        )}
      </div>
    </AdminShell>
  );
}

export default function FulfillmentPage() {
  return (
    <Suspense
      fallback={
        <AdminShell title="Vận hành" isLoading={true}>
          <div className="space-y-5">
            <PageHeaderSkeleton actionWidths={['w-24']} />
            <FulfillmentLoadingSkeleton />
          </div>
        </AdminShell>
      }
    >
      <FulfillmentContent />
    </Suspense>
  );
}
