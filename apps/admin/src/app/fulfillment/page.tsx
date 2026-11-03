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
import { LoadingSkeletonCard, LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatShortDateTimeVi,
} from '@/lib/formatters';
import { FulfillmentUiRow, PurchaseUiState, DeliveryUiState, FulfillmentSummary } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';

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

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState(orderParam || '');
  const [selectedRow, setSelectedRow] = useState<FulfillmentUiRow | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  const fetchFulfillments = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setError(null);
    try {
      const [pageRes, metricsRes] = await Promise.all([
        dataProvider.getFulfillments(
          {
            page: currentPage,
            limit: pageSize,
            status: statusFilter === 'ALL' ? undefined : (statusFilter as any),
          },
          { signal }
        ),
        dataProvider.getFulfillmentMetrics({ signal }).catch(() => null),
      ]);

      const mapped: FulfillmentUiRow[] = pageRes.items.map((i) => ({
        id: i.orderId,
        orderId: i.orderId,
        publicCode: i.publicCode,
        productTitle: i.productTitle,
        customerTg: 'Khách hàng',
        quantity: i.quantity,
        amountVnd: 0,
        paymentState: i.paymentStatus,
        purchaseState: (i.purchaseStatus as any) || 'NOT_STARTED',
        deliveryState: i.purchaseStatus === 'DELIVERED' ? 'DELIVERED' : i.purchaseStatus === 'DELIVERY_FAILED' ? 'DELIVERY_FAILED' : 'NOT_STARTED',
        mode: (i.mode as any) || 'TEST',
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

      if (metricsRes) {
        setSummary({
          queuedCount: 0,
          purchasingCount: 0,
          deliveredCount: metricsRes.deliveredCount,
          attentionCount: metricsRes.reviewCount,
          totalProcessedCount: metricsRes.purchasedCount,
        });
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (handleAuthError(err)) return;
      const message = err instanceof Error ? err.message : 'Không thể tải danh sách thực hiện đơn. Thử lại.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [dataProvider, currentPage, pageSize, statusFilter, handleAuthError]);

  useEffect(() => {
    const controller = new AbortController();
    fetchFulfillments(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchFulfillments]);

  const displayedRows = useMemo(() => {
    if (!searchQuery.trim()) return rows;
    const q = searchQuery.toLowerCase();
    return rows.filter(
      (r) =>
        r.publicCode.toLowerCase().includes(q) ||
        r.productTitle.toLowerCase().includes(q) ||
        (r.supplierRef && r.supplierRef.toLowerCase().includes(q))
    );
  }, [rows, searchQuery]);

  const handleOpenDetail = (row: FulfillmentUiRow) => {
    setSelectedRow(row);
    setIsDrawerOpen(true);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <AdminShell
      title="Mua hàng SumiStore & Giao tin Bot"
      subtitle="Quản lý chu trình mua sỉ đối tác và gửi mã thẻ qua Telegram (Real Data)"
      fulfillmentAttentionCount={summary.attentionCount}
    >
      <div className="space-y-6">
        {/* Compliance & Operational Policy Banner */}
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 sm:p-5 text-amber-900 shadow-subtle">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/20 text-amber-800 shrink-0 mt-0.5">
                <Truck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-sm tracking-tight text-amber-950">
                    Quy tắc Vận hành An toàn & Chặn Mua Trùng (Idempotency)
                  </span>
                  <span className="text-[10px] font-semibold bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full">
                    PURCHASE_LIVE_DISABLED
                  </span>
                </div>
                <p className="text-xs text-amber-800/90 leading-relaxed">
                  Đơn hàng ở trạng thái <strong>RECONCILING (Chờ đối soát)</strong> tuyệt đối bị cấm mua lại tự động qua API để bảo vệ số dư ví.
                  Nếu giao tin nhắn Telegram thất bại (`DELIVERY_FAILED`), chỉ cho phép gửi lại tin mã thẻ (`retry delivery`), không mua mới sản phẩm.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Đã mua thành công"
            value={summary.totalProcessedCount.toString()}
            subtext="Giao dịch đối tác SumiStore"
            icon={Package}
            variant="default"
          />
          <KpiCard
            title="Đã giao tin bot"
            value={summary.deliveredCount.toString()}
            subtext="Mã thẻ đã chuyển tới khách"
            icon={CheckCircle2}
            variant="success"
          />
          <KpiCard
            title="Cần can thiệp"
            value={summary.attentionCount.toString()}
            subtext="Lỗi đối soát hoặc gửi tin"
            icon={AlertTriangle}
            variant={summary.attentionCount > 0 ? 'warning' : 'default'}
          />
          <KpiCard
            title="Chế độ Mua hàng"
            value="TEST SIMULATION"
            subtext="Môi trường Sandbox Nội bộ"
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
                <option value="PURCHASED">Đã mua đối tác</option>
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
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        {/* Loading / Error / Empty States */}
        {isLoading && <LoadingSkeletonTable rows={6} />}

        {!isLoading && error && (
          <ErrorState
            title="Lỗi tải dữ liệu thực hiện đơn"
            description={error}
            onRetry={() => fetchFulfillments()}
          />
        )}

        {!isLoading && !error && displayedRows.length === 0 && (
          <EmptyState
            title="Chưa có dữ liệu thực hiện đơn nào"
            description="Hệ thống chưa ghi nhận đơn hàng nào ở bước mua đối tác hoặc giao tin nhắn."
          />
        )}

        {/* Fulfillment Table */}
        {!isLoading && !error && displayedRows.length > 0 && (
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
    <Suspense fallback={<LoadingSkeletonTable rows={8} />}>
      <FulfillmentContent />
    </Suspense>
  );
}
