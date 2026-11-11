'use client';

import React, { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  CreditCard,
  Search,
  Filter,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { KpiCard } from '@/components/KpiCard';
import { PaymentStatusBadge } from '@/components/StatusBadge';
import { PaymentDetailDrawer } from '@/components/PaymentDetailDrawer';
import { PaymentsLoadingSkeleton, PaymentsTableSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminPayment, PaymentState, PaymentsSummary } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { mapPaymentsSummary, paymentView } from '@/lib/order-view';

const VALID_PAYMENT_FILTERS = new Set<string>([
  'ALL',
  'PENDING',
  'CREATE_PENDING',
  'CREATE_UNKNOWN',
  'PAID',
  'EXPIRED',
  'CANCELED',
  'PAYMENT_REVIEW',
  'FAILED',
]);

function parsePositiveInt(raw: string | null, fallback = 1): number {
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

function PaymentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

  const tabParam = searchParams.get('tab') === 'reconciliation' ? 'reconciliation' : 'all';
  const rawStatus = searchParams.get('status') ?? 'ALL';
  const statusParam = VALID_PAYMENT_FILTERS.has(rawStatus)
    ? (rawStatus as PaymentState | 'ALL')
    : 'ALL';
  const searchParam = searchParams.get('search') ?? '';
  const pageParam = parsePositiveInt(searchParams.get('page'), 1);
  const orderParam = searchParams.get('order')?.trim() || '';

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);

  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<PaymentsSummary | null>(null);
  const [healthMode, setHealthMode] = useState<'DISABLED' | 'TEST' | 'LIVE' | null>(null);

  const [activeTab, setActiveTab] = useState<'all' | 'reconciliation'>(tabParam);
  const [statusFilter, setStatusFilter] = useState<PaymentState | 'ALL'>(statusParam);
  const [searchQuery, setSearchQuery] = useState(searchParam || orderParam);
  const debouncedSearchQuery = useDebouncedValue(searchQuery);
  const [selectedPayment, setSelectedPayment] = useState<AdminPayment | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(pageParam);
  const pageSize = 15;

  const hasLoadedPaymentsRef = useRef(false);
  const previousSearchRef = useRef(debouncedSearchQuery);
  const listRequestRef = useRef<AbortController | null>(null);
  const detailRequestRef = useRef(0);
  const handledDeepLinkRef = useRef<string>('');

  // React to URL navigation (Back/Forward or incoming deep link)
  useEffect(() => {
    setActiveTab(tabParam);
    setStatusFilter(statusParam);
    setCurrentPage(pageParam);
    const targetSearch = searchParam || orderParam;
    setSearchQuery((prev) => (prev === targetSearch ? prev : targetSearch));
  }, [tabParam, statusParam, pageParam, searchParam, orderParam]);

  // Synchronize filter/tab/page/search state back to URL
  useEffect(() => {
    const next = new URLSearchParams();
    if (activeTab === 'reconciliation') next.set('tab', 'reconciliation');
    if (activeTab === 'all' && statusFilter !== 'ALL') next.set('status', statusFilter);
    if (debouncedSearchQuery.trim()) next.set('search', debouncedSearchQuery.trim());
    if (currentPage > 1) next.set('page', String(currentPage));
    if (orderParam && debouncedSearchQuery.trim() === orderParam) next.set('order', orderParam);

    const nextStr = next.toString();
    const currStr = searchParams.toString();
    if (nextStr !== currStr) {
      router.replace(nextStr ? `/payments?${nextStr}` : '/payments', { scroll: false });
    }
  }, [activeTab, statusFilter, debouncedSearchQuery, currentPage, orderParam, router, searchParams]);

  const fetchPayments = useCallback(
    async (signal?: AbortSignal) => {
      listRequestRef.current?.abort();
      const controller = new AbortController();
      listRequestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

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
                { signal: requestSignal },
              )
            : dataProvider.getPayments(
                {
                  page: currentPage,
                  limit: pageSize,
                  status: statusFilter === 'ALL' ? undefined : statusFilter,
                  search: debouncedSearchQuery.trim() || undefined,
                },
                { signal: requestSignal },
              ),
          dataProvider.getPaymentSummary({ signal: requestSignal }),
          dataProvider.getPaymentHealth({ signal: requestSignal }),
        ]);

        if (requestSignal.aborted) return;

        setPayments(pageRes.items.map(paymentView));
        setTotalCount(pageRes.total);
        hasLoadedPaymentsRef.current = true;
        setSummary(mapPaymentsSummary(metricsRes));
        setHealthMode(healthRes.mode);
        setIsLoading(false);
      } catch (err: unknown) {
        if (requestSignal.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        setError(friendlyError(err));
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
    ],
  );

  useEffect(() => {
    if (previousSearchRef.current !== debouncedSearchQuery) {
      previousSearchRef.current = debouncedSearchQuery;
      if (currentPage !== 1) {
        setCurrentPage(1);
        return;
      }
    }
    const controller = new AbortController();
    fetchPayments(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchPayments, debouncedSearchQuery, currentPage]);

  const handleOpenDetail = useCallback(
    async (payment: AdminPayment) => {
      const requestToken = ++detailRequestRef.current;
      setSelectedPayment({ ...payment, detailLoading: true, detailError: null });
      setIsDrawerOpen(true);
      try {
        const detail = await dataProvider.getPayment(payment.id);
        if (requestToken !== detailRequestRef.current) return;
        setSelectedPayment({
          ...paymentView(detail),
          detailLoading: false,
          detailError: null,
        });
      } catch (err) {
        if (requestToken !== detailRequestRef.current) return;
        if (handleAuthError(err)) return;
        setSelectedPayment((current) =>
          current?.id === payment.id
            ? {
                ...current,
                detailLoading: false,
                detailError: friendlyError(err),
              }
            : current,
        );
      }
    },
    [dataProvider, handleAuthError],
  );

  // Auto-open matching payment drawer when arriving via ?order=<publicCode>
  useEffect(() => {
    if (!orderParam) {
      handledDeepLinkRef.current = '';
      setDeepLinkNotice(null);
      return;
    }
    if (isLoading || handledDeepLinkRef.current === orderParam) return;
    const match = payments.find(
      (p) => p.orderCode.toUpperCase() === orderParam.toUpperCase(),
    );
    handledDeepLinkRef.current = orderParam;
    if (match) {
      setDeepLinkNotice(null);
      void handleOpenDetail(match);
    } else if (!error) {
      setDeepLinkNotice(`Không tìm thấy giao dịch thanh toán cho mã đơn ${orderParam}.`);
    }
  }, [orderParam, payments, isLoading, error, handleOpenDetail]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const modeLabel =
    healthMode === 'LIVE'
      ? 'Thu tiền thật (LIVE)'
      : healthMode === 'TEST'
        ? 'Kiểm thử (TEST)'
        : healthMode === 'DISABLED'
          ? 'Đã tắt'
          : '—';

  return (
    <AdminShell
      title="Thanh toán"
      paymentReviewCount={summary ? summary.reviewCount : undefined}
      isLoading={isLoading}
    >
      <div className="space-y-5">
        <PageHeader
          title="Thanh toán & Đối soát"
          subtitle={`Giao dịch thanh toán VietQR qua payOS và đối soát giao dịch · Chế độ: ${modeLabel}`}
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

        {deepLinkNotice && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
            <span>{deepLinkNotice}</span>
            <button
              type="button"
              onClick={() => {
                setDeepLinkNotice(null);
                setSearchQuery('');
                router.replace('/payments', { scroll: false });
              }}
              className="font-semibold text-amber-800 hover:underline shrink-0"
            >
              Xem tất cả
            </button>
          </div>
        )}

        {!hasLoadedPaymentsRef.current && isLoading && <PaymentsLoadingSkeleton />}

        {!hasLoadedPaymentsRef.current && !isLoading && error && (
          <ErrorState
            title="Lỗi tải dữ liệu thanh toán"
            description={error}
            onRetry={() => fetchPayments()}
          />
        )}

        {hasLoadedPaymentsRef.current && (
          <>
            {/* 4 KPI Cards from real global PaymentMetrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Tổng số giao dịch"
                value={summary ? String(summary.totalCount) : '—'}
                subtext={
                  summary
                    ? `Hết hạn: ${summary.expiredCount} · Đã hủy: ${summary.canceledCount}`
                    : 'Chưa có số liệu'
                }
                icon={CreditCard}
                variant="default"
              />
              <KpiCard
                title="Đã thanh toán"
                value={summary ? String(summary.paidCount) : '—'}
                subtext={
                  summary
                    ? `Tổng thu: ${formatCurrencyVnd(summary.totalCollectedVnd)}`
                    : '—'
                }
                icon={CheckCircle2}
                variant="success"
              />
              <KpiCard
                title="Đang chờ thanh toán"
                value={summary ? String(summary.pendingCount) : '—'}
                subtext={
                  summary
                    ? `Giá trị chờ: ${formatCurrencyVnd(summary.pendingAmountVnd)}`
                    : '—'
                }
                icon={Clock}
                variant={summary && summary.pendingCount > 0 ? 'default' : 'default'}
              />
              <KpiCard
                title="Cần đối soát / Lỗi"
                value={summary ? String(summary.reviewCount) : '—'}
                subtext={
                  summary
                    ? `Trong đó FAILED: ${summary.failedCount} · Đối soát payOS`
                    : '—'
                }
                icon={AlertTriangle}
                variant={summary && summary.reviewCount > 0 ? 'warning' : 'default'}
              />
            </div>

            {/* Filters, Tabs & Search */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-subtle space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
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
                    Tất cả{summary ? ` (${summary.totalCount})` : ''}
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
                    {summary && summary.reviewCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 tabular-nums">
                        {summary.reviewCount}
                      </span>
                    )}
                  </button>
                </div>

                <span className="text-xs text-slate-500 font-medium">
                  Hiển thị: <strong className="text-slate-800 tabular-nums">{totalCount}</strong> giao dịch
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative min-w-[240px] max-w-sm flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm mã đơn, tên sản phẩm, orderCode..."
                    aria-label="Tìm giao dịch thanh toán"
                    className="w-full h-9 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-brand-500 transition-colors"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-slate-400" />
                  <select
                    value={activeTab === 'reconciliation' ? 'ALL' : statusFilter}
                    disabled={activeTab === 'reconciliation'}
                    aria-label="Lọc trạng thái thanh toán"
                    onChange={(e) => {
                      setStatusFilter(e.target.value as PaymentState | 'ALL');
                      setCurrentPage(1);
                    }}
                    className="h-9 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="ALL">
                      {activeTab === 'reconciliation'
                        ? 'Cần đối soát (PAYMENT_REVIEW + FAILED)'
                        : 'Tất cả trạng thái'}
                    </option>
                    <option value="PENDING">Chờ chuyển khoản</option>
                    <option value="CREATE_PENDING">Đang khởi tạo QR</option>
                    <option value="CREATE_UNKNOWN">Khởi tạo bất định</option>
                    <option value="PAID">Đã thanh toán</option>
                    <option value="EXPIRED">Đã hết hạn</option>
                    <option value="CANCELED">Đã hủy</option>
                    <option value="PAYMENT_REVIEW">Cần đối soát</option>
                    <option value="FAILED">Thất bại</option>
                  </select>
                </div>
              </div>
            </div>

            {isLoading ? (
              <PaymentsTableSkeleton rows={8} />
            ) : error ? (
              <ErrorState
                title="Lỗi tải dữ liệu thanh toán"
                description={error}
                onRetry={() => fetchPayments()}
              />
            ) : payments.length === 0 ? (
              <EmptyState
                title={
                  activeTab === 'reconciliation'
                    ? 'Không có giao dịch nào cần đối soát.'
                    : 'Chưa có giao dịch phù hợp.'
                }
                actionText={
                  searchQuery.trim() || statusFilter !== 'ALL' ? 'Xóa bộ lọc' : undefined
                }
                onAction={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                  setCurrentPage(1);
                }}
              />
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-2xl bg-white border border-slate-200 shadow-subtle">
                  <table className="w-full min-w-[700px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap">
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">payOS Order</th>
                        <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Số tiền</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Trạng thái</th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời gian</th>
                        <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {payments.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => handleOpenDetail(p)}
                          className={`hover:bg-slate-50/60 transition-colors cursor-pointer ${
                            p.needsReview ? 'bg-amber-50/20' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3.5 font-mono font-semibold text-brand-700 whitespace-nowrap">
                            {p.orderCode}
                          </td>
                          <td className="py-2.5 px-3.5 font-medium text-slate-800 max-w-[200px] truncate" title={p.productTitle}>
                            {p.productTitle}
                          </td>
                          <td className="py-2.5 px-3.5 font-mono text-slate-500 whitespace-nowrap">
                            {p.payosOrderCode ?? '—'}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatCurrencyVnd(p.amountVnd)}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <PaymentStatusBadge status={p.status} />
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-500 tabular-nums whitespace-nowrap">
                            {formatShortDateTimeVi(p.createdAt)}
                          </td>
                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleOpenDetail(p);
                              }}
                              className="text-brand-600 hover:text-brand-700 font-semibold text-xs inline-flex items-center gap-0.5"
                            >
                              Chi tiết
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 px-2 text-xs text-slate-500">
                    <span>
                      Trang <strong className="font-semibold text-slate-800 tabular-nums">{currentPage}</strong> / <span className="tabular-nums">{totalPages}</span> ({totalCount} giao dịch)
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
