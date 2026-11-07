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

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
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

        const mapped: FulfillmentUiRow[] = pageRes.items.map((i) => ({
          id: i.orderId,
          orderId: i.orderId,
          publicCode: i.publicCode,
          productTitle: i.productTitle,
          customerTg: 'Chưa cung cấp',
          quantity: i.quantity,
          amountVnd: null,
          paymentState: i.paymentStatus,
          purchaseState: [
            'NOT_STARTED',
            'QUEUED',
            'PURCHASING',
            'RECONCILING',
            'PURCHASE_FAILED',
          ].includes(i.purchaseStatus)
            ? (i.purchaseStatus as any)
            : 'CONFIRMED',
          deliveryState:
            i.purchaseStatus === 'DELIVERING'
              ? 'DELIVERING'
              : i.purchaseStatus === 'DELIVERED'
                ? 'DELIVERED'
                : i.purchaseStatus === 'DELIVERY_FAILED'
                  ? 'DELIVERY_FAILED'
                  : i.purchaseStatus === 'DELIVERY_UNCERTAIN'
                    ? 'DELIVERY_UNCERTAIN'
                    : i.purchaseStatus === 'READY_TO_DELIVER'
                      ? 'READY'
                      : 'NOT_STARTED',
          mode: i.mode,
          needsAttention: i.needsAttention,
          safeReasonCode: i.safeReasonCode,
          supplierRef: i.supplierOrderRefRedacted,
          attempts: i.purchaseAttemptCount + i.deliveryAttemptCount,
          createdAt: i.createdAt,
          updatedAt: i.updatedAt,
          timeline: [],
        }));

        setRows(mapped);
        setTotalCount(pageRes.total);
        hasLoadedFulfillmentRef.current = true;

        setSummary({
          queuedCount: healthRes.purchaseQueued,
          purchasingCount: healthRes.purchaseReconciling,
          deliveredCount: metricsRes.deliveredCount,
          attentionCount: metricsRes.reviewCount,
          totalProcessedCount: metricsRes.purchasedCount,
        });
        setHealthMode(healthRes.mode);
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
    setSelectedRow(row);
    setIsDrawerOpen(true);
    try {
      const detail = await dataProvider.getFulfillment(row.orderId);
      setSelectedRow((current) =>
        current?.id === row.id
          ? {
              ...current,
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
      title="Mua hàng & giao tin"
      fulfillmentAttentionCount={summary.attentionCount}
      isLoading={isLoading}
    >
      <div className="space-y-6">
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
                value={summary.totalProcessedCount.toString()}
                subtext="Đã mua từ đối tác"
                icon={Package}
                variant="default"
              />
              <KpiCard
                title="Đã giao tin bot"
                value={summary.deliveredCount.toString()}
                subtext="Đã gửi cho khách"
                icon={CheckCircle2}
                variant="success"
              />
              <KpiCard
                title="Cần can thiệp"
                value={summary.attentionCount.toString()}
                subtext="Cần kiểm tra"
                icon={AlertTriangle}
                variant={summary.attentionCount > 0 ? 'warning' : 'default'}
              />
              <KpiCard
                title="Chế độ Mua hàng"
                value={
                  healthMode === 'LIVE'
                    ? 'Mua hàng thật'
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

            {/* Controls: Search, Filter, Refresh */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="relative min-w-[240px] max-w-sm flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm mã đơn, tên sản phẩm..."
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-brand-500 transition-colors"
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
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors"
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

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">
                  Tổng: <strong className="text-slate-800">{totalCount}</strong> bản ghi
                </span>
                <button
                  type="button"
                  onClick={() => fetchFulfillments()}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`}
                  />
                  <span>Làm mới</span>
                </button>
              </div>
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
                <div className="overflow-x-auto rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                        <th className="py-3 px-4">Mã đơn</th>
                        <th className="py-3 px-4">Sản phẩm</th>
                        <th className="py-3 px-4 text-center">Số lượng</th>
                        <th className="py-3 px-4">Mua SumiStore</th>
                        <th className="py-3 px-4">Giao Telegram</th>
                        <th className="py-3 px-4">Thời gian</th>
                        <th className="py-3 px-4 text-right">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {displayedRows.map((r) => (
                        <tr
                          key={r.id}
                          onClick={() => handleOpenDetail(r)}
                          className="hover:bg-slate-50/60 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-4 font-mono font-medium text-slate-900">
                            {r.publicCode}
                          </td>
                          <td className="py-3.5 px-4 font-medium text-slate-800 max-w-[200px] truncate">
                            {r.productTitle}
                          </td>
                          <td className="py-3.5 px-4 text-center font-semibold text-slate-800">
                            {r.quantity}
                          </td>
                          <td className="py-3.5 px-4">
                            <PurchaseStatusBadge status={r.purchaseState} />
                          </td>
                          <td className="py-3.5 px-4">
                            <DeliveryStatusBadge status={r.deliveryState} />
                          </td>
                          <td className="py-3.5 px-4 text-slate-500 text-[11px]">
                            {formatShortDateTimeVi(r.updatedAt)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <span className="text-brand-600 hover:text-brand-700 font-semibold text-xs inline-flex items-center gap-0.5">
                              Xem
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
                      Trang {currentPage} / {totalPages}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage <= 1}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={currentPage >= totalPages}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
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
