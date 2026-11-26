'use client';

import dynamic from 'next/dynamic';
import { RefreshCw } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';

const ProductPriceDrawer = dynamic(
  () => import('@/components/ProductPriceDrawer').then((m) => m.ProductPriceDrawer),
  { ssr: false },
);

import { ProductsLoadingSkeleton, ProductsTableSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';

import { formatDateTimeVi } from '@/lib/formatters';

import { ProductStats } from '@/components/products/ProductStats';
import { ProductFilters } from '@/components/products/ProductFilters';
import { ProductTable } from '@/components/products/ProductTable';
import { ProductMobileCards } from '@/components/products/ProductMobileCards';

import { useProductsController } from '@/lib/use-products-controller';
export default function ProductsPage() {
  const {
    search,
    resetFilters,
    ready,
    page,
    selectedCategory,
    statusFilter,
    supplierFilter,
    sortField,
    setPage,
    handleSupplierChange,
    handleSearchChange,
    handleCategoryChange,
    handleStatusChange,
    handleSortChange,
    isTableLoading,
    viewMode,
    totalCount,
    categoriesList,
    metadataError,
    productsError,
    fetchProducts,
    scopedStats,
    tableLoading,
    syncInfo,
    selectedProduct,
    drawerOpen,
    isSaving,
    isRefetchingProduct,
    conflictError,
    mutatingId,
    checkingStockId,
    isSyncing,
    totalProducts,
    activeProducts,
    inStockProducts,
    outOfStockProducts,
    attentionProducts,
    refreshCurrentCatalog,
    handleTriggerSync,
    handleCheckStock,
    handleToggleStatus,
    handleSaveProduct,
    handleImageUpdated,
    openEditDrawer,
    handleRowClick,
    sortedProducts,
    syncMeta,
    totalPages,
    refetchLatest,
    closeDrawer,
  } = useProductsController();
  return (
    <AdminShell title="Sản phẩm" isLoading={viewMode === 'LOADING'}>
      <div className="space-y-5">
        {metadataError && (
          <p
            role="alert"
            className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-none border border-rose-200 dark:text-rose-300 dark:bg-rose-950/40 dark:border-rose-900"
          >
            {metadataError}
          </p>
        )}

        {/* Unified Page Header */}
        <PageHeader
          title="Kho Hàng & Bảng Giá"
          subtitle={
            syncInfo.lastSyncedAt
              ? `Đồng bộ gần nhất: ${formatDateTimeVi(syncInfo.lastSyncedAt)}`
              : 'Quản lý bảng giá, biên lãi và nguồn cung cấp'
          }
          badge={
            <StatusBadge
              tone={
                isSyncing
                  ? 'info'
                  : syncInfo.status === 'failed'
                    ? 'danger'
                    : syncInfo.status === 'stale'
                      ? 'warning'
                      : syncInfo.status === 'success'
                        ? 'success'
                        : 'neutral'
              }
              icon={isSyncing ? <RefreshCw className="w-3 h-3 animate-spin" /> : undefined}
              title={syncInfo.message || syncMeta.description}
            >
              {isSyncing
                ? 'Đang đồng bộ...'
                : syncInfo.status === 'failed'
                  ? 'Lỗi đồng bộ'
                  : syncInfo.status === 'stale'
                    ? 'Dữ liệu cũ'
                    : syncInfo.status === 'success'
                      ? 'Đã đồng bộ'
                      : 'Chờ đồng bộ'}
            </StatusBadge>
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  void refreshCurrentCatalog();
                }}
                disabled={tableLoading || !ready}
                className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isTableLoading ? 'animate-spin' : ''}`}
                />
                <span>Làm mới</span>
              </button>

              <button
                type="button"
                onClick={() => handleTriggerSync()}
                disabled={isSyncing || checkingStockId !== null || !ready}
                className="control inline-flex items-center justify-center gap-1.5 px-3.5 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Đang đồng bộ...' : 'Đồng bộ nguồn hàng'}</span>
              </button>
            </>
          }
        />

        {viewMode === 'LOADING' ? (
          <ProductsLoadingSkeleton />
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Không thể tải danh mục sản phẩm"
            message={productsError || 'Thao tác chưa hoàn tất. Vui lòng thử lại.'}
            onRetry={() => fetchProducts()}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa có sản phẩm."
            actionText="Kích hoạt đồng bộ ngay"
            onAction={handleTriggerSync}
          />
        ) : (
          <>
            <ProductStats
              totalProducts={totalProducts}
              activeProducts={activeProducts}
              outOfStockProducts={outOfStockProducts}
              attentionProducts={attentionProducts}
            />

            <ProductFilters
              search={search}
              selectedCategory={selectedCategory}
              supplierFilter={supplierFilter}
              sortField={sortField}
              statusFilter={statusFilter}
              categoriesList={categoriesList}
              totalProducts={totalProducts}
              activeProducts={activeProducts}
              inStockProducts={inStockProducts}
              outOfStockProducts={outOfStockProducts}
              disabledProducts={scopedStats?.disabled ?? null}
              unpricedProducts={scopedStats?.unpriced ?? null}
              attentionProducts={attentionProducts}
              onSearchChange={handleSearchChange}
              onCategoryChange={handleCategoryChange}
              onSupplierChange={handleSupplierChange}
              onSortChange={handleSortChange}
              onStatusChange={handleStatusChange}
            />

            {/* Results counter & pagination indicators */}
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
              <span>
                Hiển thị <strong>{sortedProducts.length}</strong> / {totalCount} sản phẩm (Trang{' '}
                {page} / {totalPages})
              </span>
              {(search ||
                selectedCategory !== 'ALL' ||
                statusFilter !== 'ALL' ||
                supplierFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    resetFilters();
                  }}
                  className="control-text text-brand-600 hover:underline text-xs font-medium dark:text-brand-400 justify-center"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>

            {/* Product Table & Mobile Cards */}
            {tableLoading ? (
              <ProductsTableSkeleton rows={8} />
            ) : sortedProducts.length === 0 ? (
              <EmptyState
                title="Không tìm thấy sản phẩm"
                description="Thử đổi từ khóa hoặc bộ lọc."
                actionText="Xóa toàn bộ bộ lọc"
                onAction={() => {
                  resetFilters();
                }}
              />
            ) : (
              <>
                <ProductTable
                  sortedProducts={sortedProducts}
                  page={page}
                  totalPages={totalPages}
                  totalCount={totalCount}
                  setPage={setPage}
                  handleRowClick={handleRowClick}
                  handleCheckStock={handleCheckStock}
                  handleToggleStatus={handleToggleStatus}
                  openEditDrawer={openEditDrawer}
                  checkingStockId={checkingStockId}
                  isSyncing={isSyncing}
                  mutatingId={mutatingId}
                />

                <ProductMobileCards
                  sortedProducts={sortedProducts}
                  page={page}
                  totalPages={totalPages}
                  totalCount={totalCount}
                  setPage={setPage}
                  handleRowClick={handleRowClick}
                  handleCheckStock={handleCheckStock}
                  handleToggleStatus={handleToggleStatus}
                  openEditDrawer={openEditDrawer}
                  checkingStockId={checkingStockId}
                  isSyncing={isSyncing}
                  mutatingId={mutatingId}
                />
              </>
            )}
          </>
        )}
      </div>

      {/* Product Drawer */}
      {drawerOpen && (
        <ProductPriceDrawer
          product={selectedProduct}
          isOpen={drawerOpen}
          isLoading={isRefetchingProduct}
          isSaving={isSaving}
          conflictError={conflictError}
          onRefetchLatest={refetchLatest}
          onClose={closeDrawer}
          onSave={handleSaveProduct}
          onImageUpdated={handleImageUpdated}
        />
      )}
    </AdminShell>
  );
}
