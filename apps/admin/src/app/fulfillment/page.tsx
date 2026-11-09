'use client';

import React, { useState, useMemo, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Package,
  Search,
  Filter,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShieldAlert,
  ChevronRight,
  ExternalLink,
  ChevronLeft,
  Truck,
  RotateCcw,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { KpiCard } from '@/components/KpiCard';
import {
  PurchaseStatusBadge,
  DeliveryStatusBadge,
  ComplianceBadge,
} from '@/components/StatusBadge';
import { FulfillmentDetailDrawer } from '@/components/FulfillmentDetailDrawer';
import { FulfillmentLoadingSkeleton, FulfillmentTableSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { formatCurrencyVnd, formatDateTimeVi, formatShortDateTimeVi } from '@/lib/formatters';
import {
  FulfillmentUiRow,
  PurchaseUiState,
  DeliveryUiState,
  FulfillmentSummary,
} from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { fulfillmentView } from '@/lib/order-view';
import { useDebouncedValue } from '@/lib/use-debounced-value';

function FulfillmentContent() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const searchParams = useSearchParams();
  const orderParam = searchParams.get('order');

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [rows, setRows] = useState<FulfillmentUiRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<FulfillmentSummary>({
    queuedCount: 0,
    purchasingCount: 0,
    deliveredCount: 0,
    attentionCount: 0,
    totalProcessedCount: 0,
  });
  const [healthMode, setHealthMode] = useState<'DISABLED' | 'TEST' | 'LIVE' | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>(['NOT_STARTED','QUEUED','PURCHASING','RECONCILING','PURCHASE_FAILED','READY_TO_DELIVER','DELIVERING','DELIVERED','DELIVERY_FAILED','DELIVERY_UNCERTAIN'].includes(searchParams.get('status') ?? '') ? searchParams.get('status')! : 'ALL');
  const [searchQuery, setSearchQuery] = useState(orderParam || '');
  const debouncedSearchQuery = useDebouncedValue(searchQuery);
  const [selectedRow, setSelectedRow] = useState<FulfillmentUiRow | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;
  const hasLoadedFulfillmentRef = React.useRef(false);

  const fetchFulfillments = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const [pageRes, metricsRes, healthRes] = await Promise.all([
          dataProvider.getFulfillments(
            {
              page: currentPage,
              limit: pageSize,
              status: statusFilter === 'ALL' ? undefined : (statusFilter as any),
            },
            { signal },
          ),
          dataProvider.getFulfillmentMetrics({ signal }),
          dataProvider.getFulfillmentHealth({ signal }),
        ]);

        if (signal?.aborted) return;
        const mapped = pageRes.items.map(fulfillmentView);

        setRows(mapped);
        setTotalCount(pageRes.total);
        hasLoadedFulfillmentRef.current = true;

        setSummary({
          queuedCount: healthRes?.purchaseQueued ?? 0,
          purchasingCount: healthRes?.purchaseReconciling ?? 0,
          deliveredCount: metricsRes?.deliveredCount ?? 0,
          attentionCount: metricsRes?.reviewCount ?? 0,
          totalProcessedCount: metricsRes?.purchasedCount ?? 0,
        });
        setHealthMode(healthRes?.mode ?? null);
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      }
    },
    [dataProvider, currentPage, pageSize, statusFilter, handleAuthError],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchFulfillments(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchFulfillments]);

  const displayedRows = useMemo(() => {
    if (!debouncedSearchQuery.trim()) return rows;
    const q = debouncedSearchQuery.toLowerCase();
    return rows.filter(
      (r) =>
        r.publicCode.toLowerCase().includes(q) ||
        r.productTitle.toLowerCase().includes(q) ||
        (r.supplierRef && r.supplierRef.toLowerCase().includes(q)),
    );
  }, [rows, debouncedSearchQuery]);

  const handleOpenDetail = async (row: FulfillmentUiRow) => {
    setSelectedRow({ ...row, detailLoading: true });
    setIsDrawerOpen(true);
    try {
      const detail = await dataProvider.getFulfillment(row.orderId);
      setSelectedRow((current) =>
        current?.id === row.id
          ? {
              ...fulfillmentView(detail),
              detailLoading: false,
              timeline: detail.events.map((event) => ({
                step: event.kind,
                time: event.createdAt,
                status: event.nextState?.includes('FAILED')
                  ? 'failed'
                  : event.nextState === detail.purchaseStatus
                    ? 'completed'
                    : 'pending',
                note: event.reasonCode ?? undefined,
              })),
            }
          : current,
      );
    } catch (err) {
      if (handleAuthError(err)) return;
      setSelectedRow((current) =>
        current?.id === row.id
          ? {
              ...current,
              detailLoading: false,
              safeReasonCode: 'DETAIL_UNAVAILABLE',
              safeReasonMessage: 'Không thể tải chi tiết vận hành.',
            }
          : current,
      );
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <AdminShell
      title="Vận hành"
      fulfillmentAttentionCount={summary.attentionCount}
      isLoading={isLoading}
    >
      <div className="space-y-5">
        {/* Unified Page Header */}
        <PageHeader
          title="Vận hành & Giao hàng"
          subtitle="Tiến trình mua hàng nhà cung cấp và chuyển giao mã ZIP cho khách"
          actions={
            <button
              type="button"
              onClick={() => fetchFulfillments()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          }
        />

        {/* Initial Full Page Loading State */}
        {!hasLoadedFulfillmentRef.current && isLoading && <FulfillmentLoadingSkeleton />}

        {/* Initial Load Error State */}
        {!hasLoadedFulfillmentRef.current && !isLoading && error && (
          <ErrorState
            title="Lỗi tải dữ liệu thực hiện đơn"
            description={error}
            onRetry={() => fetchFulfillments()}
          />
        )}

        {/* Loaded Content */}
        {hasLoadedFulfillmentRef.current && (
          <>
            {/* 4 KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Đã mua thành công"
                value={String(summary?.totalProcessedCount ?? 0)}
                subtext="Đã mua từ đối tác"
                icon={Package}
                variant="default"
              />
              <KpiCard
                title="Đã giao tin bot"
                value={String(summary?.deliveredCount ?? 0)}
                subtext="Đã gửi cho khách"
                icon={CheckCircle2}
                variant="success"
              />
              <KpiCard
                title="Cần can thiệp"
                value={String(summary?.attentionCount ?? 0)}
                subtext="Cần kiểm tra"
                icon={AlertTriangle}
                variant={(summary?.attentionCount ?? 0) > 0 ? 'warning' : 'default'}
              />
              <KpiCard
                title="Chế độ Mua hàng"
                value={
                  healthMode === 'LIVE'
                    ? 'Đang hoạt động'
                    : healthMode === 'TEST'
                      ? 'Kiểm thử'
                      : healthMode === 'DISABLED'
                        ? 'Đã tắt'
                        : 'Chưa xác minh'
                }
                subtext={healthMode === 'LIVE' ? 'Sử dụng số dư ví SumiStore' : undefined}
                icon={Clock}
                variant="default"
              />
            </div>

            {/* Controls: Search, Filter */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-subtle flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative min-w-[240px] max-w-sm flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm mã đơn, tên sản phẩm..."
                    className="w-full h-9 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-brand-500 transition-colors"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-slate-400" />
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-9 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer"
                  >
                    <option value="ALL">Tất cả trạng thái</option>
                    <option value="READY_TO_DELIVER">Đã mua đối tác</option>
                    <option value="DELIVERED">Đã giao khách</option>
                    <option value="RECONCILING">Cần đối soát</option>
                    <option value="PURCHASE_FAILED">Mua thất bại</option>
                    <option value="DELIVERY_FAILED">Giao thất bại</option>
                  </select>
                </div>
              </div>

              <span className="text-xs text-slate-500 font-medium">
                Tổng: <strong className="text-slate-800 font-mono tabular-nums">{totalCount}</strong> bản ghi
              </span>
            </div>

            {/* Fulfillment Table Loading / Error / Empty / Content */}
            {isLoading ? (
              <FulfillmentTableSkeleton rows={8} />
            ) : error ? (
              <ErrorState
                title="Lỗi tải dữ liệu thực hiện đơn"
                description={error}
                onRetry={() => fetchFulfillments()}
              />
            ) : displayedRows.length === 0 ? (
              <EmptyState title="Chưa có đơn phù hợp." />
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-2xl bg-white border border-slate-200 shadow-subtle">
                  <table className="w-full min-w-[680px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap">
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
                        <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">Số lượng</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mua SumiStore</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Giao Telegram</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời gian</th>
                        <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {displayedRows.map((r) => (
                        <tr
                          key={r.id}
                          onClick={() => handleOpenDetail(r)}
                          className="hover:bg-slate-50/60 transition-colors cursor-pointer"
                        >
                          <td className="py-2.5 px-3.5 font-mono font-semibold text-brand-700">
                            {r.publicCode}
                          </td>
                          <td className="py-2.5 px-3.5 font-medium text-slate-800 max-w-[200px] truncate" title={r.productTitle}>
                            {r.productTitle}
                          </td>
                          <td className="py-2.5 px-3.5 text-center font-bold text-slate-900 font-mono tabular-nums">
                            {r.quantity}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <PurchaseStatusBadge status={r.purchaseState} />
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <DeliveryStatusBadge status={r.deliveryState} />
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-500 font-mono tabular-nums">
                            {formatShortDateTimeVi(r.updatedAt)}
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            <span className="text-brand-600 hover:text-brand-700 font-semibold text-xs inline-flex items-center gap-0.5">
                              Chi tiết
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 px-2 text-xs text-slate-500">
                    <span>
                      Trang <strong className="font-semibold text-slate-800 font-mono tabular-nums">{currentPage}</strong> / <span className="font-mono tabular-nums">{totalPages}</span> ({totalCount} đơn)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Trang trước"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage <= 1}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition-colors shadow-xs"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Trang sau"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={currentPage >= totalPages}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition-colors shadow-xs"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Drawer Detail */}
        {selectedRow && (
          <FulfillmentDetailDrawer
            fulfillment={selectedRow}
            isOpen={isDrawerOpen}
            onClose={() => setIsDrawerOpen(false)}
            onFulfillmentUpdated={async () => {
              await fetchFulfillments();
              if (selectedRow) await handleOpenDetail(selectedRow);
            }}
          />
        )}
      </div>
    </AdminShell>
  );
}

export default function FulfillmentPage() {
  return (
    <Suspense fallback={<FulfillmentLoadingSkeleton />}>
      <FulfillmentContent />
    </Suspense>
  );
}
