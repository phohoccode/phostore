'use client';

import React, { useState, useMemo, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  CreditCard,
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
  Info,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { KpiCard } from '@/components/KpiCard';
import { PaymentStatusBadge, ComplianceBadge } from '@/components/StatusBadge';
import { PaymentDetailDrawer } from '@/components/PaymentDetailDrawer';
import { PaymentsLoadingSkeleton, PaymentsTableSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { formatCurrencyVnd, formatDateTimeVi, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminPayment, PaymentState, PaymentsSummary } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useDebouncedValue } from '@/lib/use-debounced-value';

function PaymentsContent() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'reconciliation' ? 'reconciliation' : 'all';

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<PaymentsSummary>({
    pendingCount: 0,
    paidCount: 0,
    expiredCount: 0,
    reviewCount: 0,
    totalCollectedVnd: 0,
    pendingAmountVnd: 0,
  });
  const [healthMode, setHealthMode] = useState<'DISABLED' | 'TEST' | 'LIVE' | null>(null);

  const [activeTab, setActiveTab] = useState<'all' | 'reconciliation'>(initialTab);
  const [statusFilter, setStatusFilter] = useState<PaymentState | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebouncedValue(searchQuery);
  const [selectedPayment, setSelectedPayment] = useState<AdminPayment | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;
  const hasLoadedPaymentsRef = React.useRef(false);

  const mapPayment = useCallback(
    (i: any): AdminPayment => ({
      id: i.id,
      orderCode: i.publicCode,
      customerTg: 'Chưa cung cấp',
      productTitle: i.title,
      amountVnd: i.amountVnd,
      status: i.status,
      createdAt: i.createdAt,
      expiresAt: i.expiresAt ?? null,
      paidAt: i.status === 'PAID' ? i.updatedAt : null,
      payosOrderCode: null,
      payosPaymentLinkId: i.token || null,
      safeTransactionRef: null,
      isChecksumVerified: null,
      isIdempotentProcessed: null,
      complianceStatus: i.policy,
      isTestMode: i.mode === 'TEST',
      timeline: [],
    }),
    [],
  );

  const fetchPayments = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const [pageRes, metricsRes, healthRes] = await Promise.all([
          activeTab === 'reconciliation'
            ? dataProvider.getPaymentReconciliation(
                {
                  page: currentPage,
                  limit: pageSize,
                  search: debouncedSearchQuery.trim() || undefined,
                },
                { signal },
              )
            : dataProvider.getPayments(
                {
                  page: currentPage,
                  limit: pageSize,
                  status: statusFilter === 'ALL' ? undefined : statusFilter,
                  search: debouncedSearchQuery.trim() || undefined,
                },
                { signal },
              ),
          dataProvider.getPaymentSummary({ signal }),
          dataProvider.getPaymentHealth({ signal }),
        ]);

        const mapped: AdminPayment[] = pageRes.items.map(mapPayment);

        setPayments(mapped);
        setTotalCount(pageRes.total);
        hasLoadedPaymentsRef.current = true;

        setSummary({
          pendingCount: 0,
          paidCount: metricsRes.paidCount,
          expiredCount: 0,
          reviewCount: metricsRes.reviewCount,
          totalCollectedVnd: metricsRes.paidAmountVnd,
          pendingAmountVnd: 0,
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
    [
      dataProvider,
      currentPage,
      pageSize,
      statusFilter,
      activeTab,
      debouncedSearchQuery,
      handleAuthError,
      mapPayment,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchPayments(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchPayments]);

  const displayedPayments = useMemo(() => payments, [payments]);

  const handleOpenDetail = async (payment: AdminPayment) => {
    setSelectedPayment({ ...payment, detailLoading: true, detailError: null });
    setIsDrawerOpen(true);
    try {
      const detail = await dataProvider.getPayment(payment.id);
      setSelectedPayment({
        ...mapPayment(detail),
        timeline: detail.events.map((event: any) => ({
          step: event.kind,
          time: event.createdAt,
          status:
            event.nextStatus === 'FAILED'
              ? 'failed'
              : event.nextStatus === detail.status
                ? 'completed'
                : 'pending',
          note: event.reasonCode ?? undefined,
        })),
        detailLoading: false,
      });
    } catch (err) {
      if (handleAuthError(err)) return;
      setSelectedPayment((current) =>
        current?.id === payment.id
          ? { ...current, detailLoading: false, detailError: 'Không thể tải chi tiết thanh toán.' }
          : current,
      );
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <AdminShell
      title="Thanh toán"
      paymentReviewCount={summary.reconciliationCount}
      isLoading={isLoading}
    >
      <div className="space-y-5">
        {/* Unified Page Header */}
        <PageHeader
          title="Thanh toán & Đối soát"
          subtitle="Giao dịch thanh toán VietQR qua payOS và đối soát giao dịch"
          actions={
            <button
              type="button"
              onClick={() => fetchPayments()}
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
        {!hasLoadedPaymentsRef.current && isLoading && <PaymentsLoadingSkeleton />}

        {/* Initial Load Error State */}
        {!hasLoadedPaymentsRef.current && !isLoading && error && (
          <ErrorState
            title="Lỗi tải dữ liệu thanh toán"
            description={error}
            onRetry={() => fetchPayments()}
          />
        )}

        {/* Loaded Content */}
        {hasLoadedPaymentsRef.current && (
          <>
            {/* 4 KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Tổng số giao dịch"
                value={totalCount.toString()}
                icon={CreditCard}
                variant="default"
              />
              <KpiCard
                title="Đã thanh toán"
                value={summary.paidCount.toString()}
                subtext={`Doanh số: ${formatCurrencyVnd(summary.totalCollectedVnd)}`}
                icon={CheckCircle2}
                variant="success"
              />
              <KpiCard
                title="Cần đối soát / chú ý"
                value={summary.reviewCount.toString()}
                subtext="Giao dịch cần kiểm tra trạng thái"
                icon={AlertTriangle}
                variant={summary.reviewCount > 0 ? 'warning' : 'default'}
              />
              <KpiCard
                title="Chế độ thanh toán"
                value={
                  healthMode === 'LIVE'
                    ? 'Thu tiền thật'
                    : healthMode === 'TEST'
                      ? 'Kiểm thử'
                      : healthMode === 'DISABLED'
                        ? 'Đã tắt'
                        : 'Chưa xác minh'
                }
                subtext={healthMode === 'LIVE' ? 'Tiền về tài khoản ngân hàng' : undefined}
                icon={Clock}
                variant="default"
              />
            </div>

            {/* Filters, Tabs & Search */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-subtle space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Tabs: Tất cả vs Cần đối soát */}
                <div className="flex items-center gap-1.5 p-0.5 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('all');
                      setCurrentPage(1);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all ${
                      activeTab === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tất cả ({totalCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('reconciliation');
                      setCurrentPage(1);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      activeTab === 'reconciliation'
                        ? 'bg-white text-amber-800 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Hộp thư Đối soát</span>
                    {summary.reviewCount > 0 && (
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Search */}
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

                {/* Status Dropdown */}
                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-slate-400" />
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as any);
                      setCurrentPage(1);
                    }}
                    className="h-9 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer"
                  >
                    <option value="ALL">Tất cả trạng thái</option>
                    <option value="PENDING">Chờ thanh toán</option>
                    <option value="PAID">Đã thanh toán</option>
                    <option value="EXPIRED">Đã hết hạn</option>
                    <option value="CANCELED">Đã hủy</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Payments Table Loading / Error / Empty / Content */}
            {isLoading ? (
              <PaymentsTableSkeleton rows={8} />
            ) : error ? (
              <ErrorState
                title="Lỗi tải dữ liệu thanh toán"
                description={error}
                onRetry={() => fetchPayments()}
              />
            ) : displayedPayments.length === 0 ? (
              <EmptyState title="Chưa có giao dịch phù hợp." />
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-2xl bg-white border border-slate-200 shadow-subtle">
                  <table className="w-full min-w-[640px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap">
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
                        <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Số tiền</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Trạng thái</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời gian</th>
                        <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {displayedPayments.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => handleOpenDetail(p)}
                          className="hover:bg-slate-50/60 transition-colors cursor-pointer"
                        >
                          <td className="py-2.5 px-3.5 font-mono font-semibold text-brand-700">
                            {p.orderCode}
                          </td>
                          <td className="py-2.5 px-3.5 font-medium text-slate-800 max-w-[200px] truncate" title={p.productTitle}>
                            {p.productTitle}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 font-mono tabular-nums">
                            {formatCurrencyVnd(p.amountVnd)}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <PaymentStatusBadge status={p.status} />
                          </td>

                          <td className="py-2.5 px-3.5 text-slate-500 font-mono tabular-nums">
                            {formatShortDateTimeVi(p.createdAt)}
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
                      Trang <strong className="font-semibold text-slate-800 font-mono tabular-nums">{currentPage}</strong> / <span className="font-mono tabular-nums">{totalPages}</span> ({totalCount} giao dịch)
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
        {selectedPayment && (
          <PaymentDetailDrawer
            payment={selectedPayment}
            isOpen={isDrawerOpen}
            onClose={() => setIsDrawerOpen(false)}
          />
        )}
      </div>
    </AdminShell>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<PaymentsLoadingSkeleton />}>
      <PaymentsContent />
    </Suspense>
  );
}
