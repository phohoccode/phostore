'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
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
import { DiscountTable } from '@/components/discounts/discount-table';
import { DiscountsTableSkeleton } from '@/components/LoadingSkeleton';
import type { AdminDiscountCode } from '@sumistore/contracts';

const AdminConfirmDialog = dynamic(
  () => import('@/components/AdminDialog').then((m) => m.AdminConfirmDialog),
  { ssr: false },
);

const DiscountFormDrawer = dynamic(
  () => import('@/components/discounts/discount-form-drawer').then((m) => m.DiscountFormDrawer),
  { ssr: false },
);

const DiscountDetailDrawer = dynamic(
  () => import('@/components/discounts/discount-detail-drawer').then((m) => m.DiscountDetailDrawer),
  { ssr: false },
);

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
                className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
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
                className="control inline-flex items-center gap-1.5 px-3.5 bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo mã mới</span>
              </button>
            </div>
          }
        />

        {/* Search & Filter Toolbar (Inline Toolbar) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] max-w-sm flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm nhanh theo mã giảm giá..."
              className="form-field w-full pl-9 pr-3 bg-white/80 border border-slate-200/80 text-xs text-slate-900 placeholder:text-slate-400 transition-all dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-100 shadow-none"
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
              className="form-field bg-white/80 border border-slate-200/80 px-2.5 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-200 shadow-none"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang bật</option>
              <option value="INACTIVE">Tạm tắt</option>
            </select>

            {/* Visibility Filter */}
            <select
              value={visibilityFilter}
              aria-label="Lọc theo chế độ hiển thị"
              onChange={(e) => {
                setVisibilityFilter(e.target.value);
                setPage(1);
              }}
              className="form-field bg-white/80 border border-slate-200/80 px-2.5 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-200 shadow-none"
            >
              <option value="ALL">Tất cả chế độ</option>
              <option value="PUBLIC">Công khai</option>
              <option value="PRIVATE">Riêng tư</option>
            </select>

            <span className="text-xs text-slate-500 font-medium dark:text-slate-400 ml-1">
              {isLoading || isFetching ? (
                <span className="inline-block w-16 h-3.5 bg-slate-200 dark:bg-slate-800 animate-pulse rounded-none" />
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
          <DiscountsTableSkeleton rows={8} />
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
          <div className="bg-white/70 dark:bg-slate-900/70 rounded-none lg:border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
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
      {isFormOpen && (
        <DiscountFormDrawer
          isOpen={isFormOpen}
          onClose={() => {
            setIsFormOpen(false);
            setEditingItem(null);
          }}
          initialData={editingItem}
          onSuccess={() => void fetchDiscounts()}
        />
      )}

      {/* Detail Drawer */}
      {isDetailOpen && (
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
      )}

      {/* Confirm Deactivate Dialog with exact styling matching announcements */}
      {deactivateTarget && (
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
            <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 p-3 rounded-none border border-slate-100 dark:border-slate-700/60">
              <strong>Mã giảm giá:</strong> {deactivateTarget.code}
            </p>
          }
        />
      )}
    </AdminShell>
  );
}
