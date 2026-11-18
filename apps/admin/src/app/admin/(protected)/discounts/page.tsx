'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Tag,
  Search,
  RefreshCw,
  Plus,
  AlertTriangle,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { TablePagination } from '@/components/TablePagination';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { AdminConfirmDialog } from '@/components/AdminDialog';
import { DiscountTable } from '@/components/discounts/discount-table';
import { DiscountFormDrawer } from '@/components/discounts/discount-form-drawer';
import { DiscountDetailDrawer } from '@/components/discounts/discount-detail-drawer';
import type { AdminDiscountCode } from '@sumistore/contracts';

function AdminDiscountsSkeleton() {
  return (
    <div
      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 animate-pulse"
      aria-busy="true"
      aria-label="Đang tải danh sách mã giảm giá"
    >
      <div className="h-6 bg-slate-100 dark:bg-slate-800 rounded w-1/4" />
      {[1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="h-10 bg-slate-100 dark:bg-slate-800 rounded w-full" />
      ))}
    </div>
  );
}

export default function DiscountsAdminPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();

  // Filters & Pagination State
  const [items, setItems] = useState<AdminDiscountCode[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState(1);
  const limit = 20;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [visibilityFilter, setVisibilityFilter] = useState<string>('ALL');
  const debouncedSearch = useDebouncedValue(search);

  // Loading & Error States
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Drawer & Dialog States
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AdminDiscountCode | null>(null);

  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [viewingItem, setViewingItem] = useState<AdminDiscountCode | null>(null);

  const [deactivateTarget, setDeactivateTarget] = useState<AdminDiscountCode | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);

  const listRequestRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const fetchDiscounts = useCallback(
    async (signal?: AbortSignal) => {
      const currentRequestId = ++requestIdRef.current;
      listRequestRef.current?.abort();
      const controller = new AbortController();
      listRequestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

      setIsFetching(true);
      setError(null);

      try {
        const res = await dataProvider.getDiscountCodes(
          {
            page,
            limit,
            active:
              statusFilter === 'ALL'
                ? undefined
                : statusFilter === 'ACTIVE'
                  ? 'true'
                  : 'false',
            visibility:
              visibilityFilter === 'ALL'
                ? undefined
                : (visibilityFilter as 'PUBLIC' | 'PRIVATE'),
          },
          { signal: requestSignal },
        );

        if (requestSignal.aborted || currentRequestId !== requestIdRef.current) return;

        setItems(res.items);
        setTotalCount(res.total);
      } catch (err: any) {
        if (requestSignal.aborted || currentRequestId !== requestIdRef.current) return;
        if (err?.name === 'AbortError') return;
        if (err?.statusCode === 401) {
          handleAuthError(err);
          return;
        }
        setError(err?.message || 'Không thể tải danh sách mã giảm giá từ máy chủ');
      } finally {
        if (currentRequestId === requestIdRef.current) {
          setIsFetching(false);
          setIsLoading(false);
        }
      }
    },
    [dataProvider, page, limit, statusFilter, visibilityFilter, handleAuthError],
  );

  useEffect(() => {
    void fetchDiscounts();
  }, [fetchDiscounts]);

  // Client-side search filtering (avoids 400 INVALID_QUERY on BFF query allowlist)
  const filteredItems = useMemo(() => {
    if (!items) return [];
    if (!debouncedSearch.trim()) return items;
    const term = debouncedSearch.trim().toUpperCase();
    return items.filter((item) => item.code.includes(term));
  }, [items, debouncedSearch]);

  const handleToggleActive = async (item: AdminDiscountCode) => {
    if (item.isActive) {
      setDeactivateTarget(item);
    } else {
      try {
        await dataProvider.patchDiscountCode(item.id, {
          revision: item.revision,
          isActive: true,
        });
        notifications.info('Thành công', `Đã kích hoạt lại mã ${item.code} thành công`);
        void fetchDiscounts();
      } catch (err: any) {
        notifications.error(err);
      }
    }
  };

  const handleDeactivateConfirm = async () => {
    if (!deactivateTarget) return;
    setIsDeactivating(true);
    try {
      await dataProvider.patchDiscountCode(deactivateTarget.id, {
        revision: deactivateTarget.revision,
        isActive: false,
      });
      notifications.info('Thành công', `Đã tạm tắt mã giảm giá ${deactivateTarget.code}`);
      setDeactivateTarget(null);
      void fetchDiscounts();
    } catch (err: any) {
      notifications.error(err);
    } finally {
      setIsDeactivating(false);
    }
  };

  return (
    <AdminShell
      title="Mã giảm giá"
      subtitle="Quản trị mã khuyến mãi và chính sách chiết khấu đơn hàng"
      isLoading={isLoading}
    >
      <div className="space-y-5">
        <PageHeader
          title="Mã giảm giá"
          subtitle="Quản lý mã khuyến mãi, thiết lập tỷ lệ chiết khấu và theo dõi hạn ngạch sử dụng"
          badge={totalCount > 0 ? `${totalCount} mã giảm giá` : undefined}
          actions={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchDiscounts()}
                disabled={isLoading || isFetching}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 ${isFetching ? 'animate-spin' : ''}`}
                />
                <span>Làm mới</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setIsFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white shadow-xs transition-colors active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo mã mới</span>
              </button>
            </div>
          }
        />

        {/* Search & Filter Toolbar */}
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-slate-900 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] max-w-sm flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm nhanh theo mã giảm giá..."
              className="w-full h-9 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-all dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Status Filter */}
            <select
              value={statusFilter}
              aria-label="Lọc theo trạng thái"
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang bật (Active)</option>
              <option value="INACTIVE">Tạm tắt (Inactive)</option>
            </select>

            {/* Visibility Filter */}
            <select
              value={visibilityFilter}
              aria-label="Lọc theo chế độ hiển thị"
              onChange={(e) => {
                setVisibilityFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
            >
              <option value="ALL">Tất cả chế độ</option>
              <option value="PUBLIC">Công khai (Public)</option>
              <option value="PRIVATE">Riêng tư (Private)</option>
            </select>

            <span className="text-xs text-slate-500 font-medium dark:text-slate-400 ml-1">
              {isLoading || isFetching ? (
                <span className="inline-block w-16 h-3.5 bg-slate-200 dark:bg-slate-800 animate-pulse rounded" />
              ) : (
                <>
                  Tìm thấy{' '}
                  <strong className="text-slate-800 dark:text-slate-200 tabular-nums">
                    {filteredItems.length}
                  </strong>{' '}
                  mã giảm giá
                </>
              )}
            </span>
          </div>
        </div>

        {/* Content Section */}
        {isLoading || isFetching ? (
          <AdminDiscountsSkeleton />
        ) : error ? (
          <ErrorState
            title="Không thể tải danh sách mã giảm giá"
            description={error}
            onRetry={() => void fetchDiscounts()}
          />
        ) : filteredItems.length === 0 ? (
          <EmptyState
            title="Chưa có mã giảm giá nào"
            description="Hãy tạo mã giảm giá đầu tiên để triển khai các chương trình chiết khấu và ưu đãi cho khách hàng."
            actionText="Tạo mã giảm giá mới"
            onAction={() => {
              setEditingItem(null);
              setIsFormOpen(true);
            }}
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <DiscountTable
              items={filteredItems}
              onViewDetail={(item) => {
                setViewingItem(item);
                setIsDetailOpen(true);
              }}
              onEdit={(item) => {
                setEditingItem(item);
                setIsFormOpen(true);
              }}
              onToggleActive={handleToggleActive}
            />

            {/* Pagination inside Card Footer */}
            {totalCount > limit && (
              <div className="p-3 border-t border-slate-100 dark:border-slate-800">
                <TablePagination
                  page={page}
                  totalPages={Math.ceil(totalCount / limit)}
                  totalCount={totalCount}
                  onPageChange={setPage}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Creation / Edit Drawer */}
      <DiscountFormDrawer
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingItem(null);
        }}
        initialData={editingItem}
        onSuccess={() => void fetchDiscounts()}
      />

      {/* Detail Drawer */}
      <DiscountDetailDrawer
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setViewingItem(null);
        }}
        code={viewingItem}
        onEdit={(item) => {
          setIsDetailOpen(false);
          setEditingItem(item);
          setIsFormOpen(true);
        }}
        onToggleActive={handleToggleActive}
      />

      {/* Confirm Deactivate Dialog with exact styling matching announcements */}
      <AdminConfirmDialog
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivateConfirm}
        intent="warning"
        title="Tạm tắt mã giảm giá?"
        description="Mã sẽ tạm thời bị vô hiệu hóa trên Website của khách hàng. Các đơn hàng đang giữ chỗ trước đó vẫn được bảo vệ đến khi hết hạn."
        confirmText="Tạm tắt mã"
        cancelText="Hủy bỏ"
        isLoading={isDeactivating}
        details={
          deactivateTarget && (
            <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 p-3 rounded-xl border border-slate-100 dark:border-slate-700/60">
              <strong>Mã giảm giá:</strong> {deactivateTarget.code}
            </p>
          )
        }
      />
    </AdminShell>
  );
}
