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
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { KpiCard } from '@/components/KpiCard';
import { PaymentStatusBadge } from '@/components/StatusBadge';
import { PaymentDetailDrawer } from '@/components/PaymentDetailDrawer';
import {
  PageHeaderSkeleton,
  PaymentsLoadingSkeleton,
  PaymentsTableSkeleton,
} from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { TablePagination } from '@/components/TablePagination';
import { friendlyError } from '@/lib/admin-feedback';
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminPayment, PaymentState, PaymentsSummary } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { mapPaymentsSummary, paymentView } from '@/lib/order-view';
import { paymentsQueryCache, createQueryKey } from '@/lib/query-cache';

const VALID_PAYMENT_FILTERS = new Set<string>([
  'ALL',
  'PENDING',
  'CREATE_PENDING',
  'CREATE_UNKNOWN',
  'CANCEL_PENDING',
  'PAID',
  'EXPIRED',
  'CANCELED',
  'PAYMENT_REVIEW',
  'FAILED',
]);
const VALID_CHANNELS = new Set(['ALL', 'TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']);
type PaymentChannel = 'ALL' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';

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
  const { refreshBadges, updateBadges } = useAdminBadges();

  const tabParam = searchParams.get('tab') === 'reconciliation' ? 'reconciliation' : 'all';
  const rawStatus = searchParams.get('status') ?? 'ALL';
  const statusParam = VALID_PAYMENT_FILTERS.has(rawStatus)
    ? (rawStatus as PaymentState | 'ALL')
    : 'ALL';
  const searchParam = searchParams.get('search') ?? '';
  const pageParam = parsePositiveInt(searchParams.get('page'), 1);
  const orderParam = searchParams.get('order')?.trim() || '';
  const rawChannel = searchParams.get('channel') ?? 'ALL';
  const channelParam = (VALID_CHANNELS.has(rawChannel) ? rawChannel : 'ALL') as PaymentChannel;

  const initialKey = createQueryKey('payments', {
    tab: tabParam,
    status: tabParam === 'all' && statusParam !== 'ALL' ? statusParam : undefined,
    search: (searchParam || orderParam).trim() || undefined,
    page: pageParam,
    channel: channelParam === 'ALL' ? undefined : channelParam,
  });
  const cachedInitial = paymentsQueryCache.get(initialKey);

  const [isLoading, setIsLoading] = useState(() => !cachedInitial);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);

  const [payments, setPayments] = useState<AdminPayment[]>(() => cachedInitial?.data ?? []);
  const [totalCount, setTotalCount] = useState<number>(() => cachedInitial?.total ?? 0);
  const [summary, setSummary] = useState<PaymentsSummary | null>(null);
  const [healthMode, setHealthMode] = useState<'DISABLED' | 'TEST' | 'LIVE' | null>(null);

  const [activeTab, setActiveTab] = useState<'all' | 'reconciliation'>(tabParam);
  const [statusFilter, setStatusFilter] = useState<PaymentState | 'ALL'>(statusParam);
  const [channelFilter, setChannelFilter] = useState<PaymentChannel>(channelParam);
  const [searchQuery, setSearchQuery] = useState(searchParam || orderParam);
  const debouncedSearchQuery = useDebouncedValue(searchQuery);
  const [selectedPayment, setSelectedPayment] = useState<AdminPayment | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(pageParam);
  const pageSize = 15;

  const hasLoadedPaymentsRef = useRef(Boolean(cachedInitial));
  const previousSearchRef = useRef(debouncedSearchQuery);
  const listRequestRef = useRef<AbortController | null>(null);
  const paymentRequestIdRef = useRef(0);
  const detailRequestRef = useRef(0);
  const handledDeepLinkRef = useRef<string>('');

  // React to URL navigation (Back/Forward or incoming deep link)
  useEffect(() => {
    setActiveTab(tabParam);
    setStatusFilter(statusParam);
    setChannelFilter(channelParam);
    setCurrentPage(pageParam);
    const targetSearch = searchParam || orderParam;
    setSearchQuery((prev) => (prev === targetSearch ? prev : targetSearch));
  }, [tabParam, statusParam, channelParam, pageParam, searchParam, orderParam]);

  // Synchronize filter/tab/page/search state back to URL
  useEffect(() => {
    const next = new URLSearchParams();
    if (activeTab === 'reconciliation') next.set('tab', 'reconciliation');
    if (activeTab === 'all' && statusFilter !== 'ALL') next.set('status', statusFilter);
    if (channelFilter !== 'ALL') next.set('channel', channelFilter);
    if (debouncedSearchQuery.trim()) next.set('search', debouncedSearchQuery.trim());
    if (currentPage > 1) next.set('page', String(currentPage));
    if (orderParam && debouncedSearchQuery.trim() === orderParam) next.set('order', orderParam);

    const nextStr = next.toString();
    const currStr = searchParams.toString();
    if (nextStr !== currStr) {
      router.replace(nextStr ? `/admin/payments?${nextStr}` : '/admin/payments', { scroll: false });
    }
  }, [activeTab, statusFilter, channelFilter, debouncedSearchQuery, currentPage, orderParam, router, searchParams]);

  const fetchPayments = useCallback(
    async (signal?: AbortSignal, options?: { forceRefresh?: boolean }) => {
      const currentRequestId = ++paymentRequestIdRef.current;
      listRequestRef.current?.abort();
      const controller = new AbortController();
      listRequestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

      const queryKey = createQueryKey('payments', {
        tab: activeTab,
        status: activeTab === 'all' && statusFilter !== 'ALL' ? statusFilter : undefined,
        channel: channelFilter === 'ALL' ? undefined : channelFilter,
        search: debouncedSearchQuery.trim() || undefined,
        page: currentPage,
      });

      const cached = paymentsQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh) {
        setPayments(cached.data);
        setTotalCount(cached.total ?? cached.data.length);
        setIsLoading(false);
        hasLoadedPaymentsRef.current = true;
        return;
      }

      if (payments.length === 0) {
        setIsLoading(true);
      }
      setIsFetching(true);
      setError(null);
      try {
        const [pageRes, metricsRes, healthRes] = await Promise.all([
          activeTab === 'reconciliation'
            ? dataProvider.getPaymentReconciliation(
                {
                  page: currentPage,
                  limit: pageSize,
                  search: debouncedSearchQuery.trim() || undefined,
                  channel: channelFilter === 'ALL' ? undefined : channelFilter,
                },
                { signal: requestSignal },
              )
            : dataProvider.getPayments(
                {
                  page: currentPage,
                  limit: pageSize,
                  status: statusFilter === 'ALL' ? undefined : statusFilter,
                  search: debouncedSearchQuery.trim() || undefined,
                  channel: channelFilter === 'ALL' ? undefined : channelFilter,
                },
                { signal: requestSignal },
              ),
          dataProvider.getPaymentSummary({ signal: requestSignal }),
          dataProvider.getPaymentHealth({ signal: requestSignal }),
        ]);

        if (requestSignal.aborted || currentRequestId !== paymentRequestIdRef.current) return;

        const mappedPayments = pageRes.items.map(paymentView);
        paymentsQueryCache.set(queryKey, mappedPayments, pageRes.total);

        setPayments(mappedPayments);
        setTotalCount(pageRes.total);
        hasLoadedPaymentsRef.current = true;
        const mappedSummary = mapPaymentsSummary(metricsRes);
        setSummary(mappedSummary);
        updateBadges({ paymentReviewCount: mappedSummary.reviewCount });
        setHealthMode(healthRes.mode);
        setIsLoading(false);
      } catch (err: unknown) {
        if (requestSignal.aborted || currentRequestId !== paymentRequestIdRef.current || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        setError(friendlyError(err));
        setIsLoading(false);
      } finally {
        if (listRequestRef.current === controller && currentRequestId === paymentRequestIdRef.current) {
          setIsFetching(false);
        }
      }
    },
    [
      dataProvider,
      currentPage,
      pageSize,
      statusFilter,
      channelFilter,
      activeTab,
      debouncedSearchQuery,
      payments.length,
      handleAuthError,
      updateBadges,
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
    <AdminShell title="Thanh toán" isLoading={isLoading}>
      <div className="space-y-5">
        <PageHeader
          title="Thanh toán & Đối soát"
          subtitle={`Giao dịch thanh toán VietQR qua payOS và đối soát giao dịch`}
          actions={
            <button
              type="button"
              onClick={() => {
                void fetchPayments(undefined, { forceRefresh: true });
                void refreshBadges({ force: true });
              }}
              disabled={isLoading || isFetching}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 ${isFetching ? 'animate-spin' : ''}`}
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
                router.replace('/admin/payments', { scroll: false });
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
                      const nextKey = createQueryKey('payments', {
                        tab: 'all',
                        status: statusFilter !== 'ALL' ? statusFilter : undefined,
                        search: debouncedSearchQuery.trim() || undefined,
                        page: 1,
                      });
                      const cached = paymentsQueryCache.get(nextKey);
                      if (cached) {
                        setPayments(cached.data);
                        setTotalCount(cached.total ?? cached.data.length);
                        setIsLoading(false);
                      }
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
                      const nextKey = createQueryKey('payments', {
                        tab: 'reconciliation',
                        search: debouncedSearchQuery.trim() || undefined,
                        page: 1,
                      });
                      const cached = paymentsQueryCache.get(nextKey);
                      if (cached) {
                        setPayments(cached.data);
                        setTotalCount(cached.total ?? cached.data.length);
                        setIsLoading(false);
                      }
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

                <div className="flex items-center gap-2 justify-between">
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
                    <option value="CANCEL_PENDING">Đang kiểm tra hủy</option>
                    <option value="PAYMENT_REVIEW">Cần đối soát</option>
                    <option value="FAILED">Thất bại</option>
                  </select>
                  <select
                    value={channelFilter}
                    aria-label="Lọc kênh bán hàng"
                    onChange={(e) => {
                      setChannelFilter(e.target.value as PaymentChannel);
                      setCurrentPage(1);
                    }}
                    className="h-9 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer"
                  >
                    <option value="ALL">Tất cả kênh</option>
                    <option value="TELEGRAM_QR">Telegram QR</option>
                    <option value="TELEGRAM_STARS">Telegram Stars</option>
                    <option value="WEBSITE">Website</option>
                    <option value="UNKNOWN">Kênh chưa xác định</option>
                  </select>
                </div>
              </div>
            </div>

            {isLoading && payments.length === 0 ? (
              <PaymentsTableSkeleton rows={8} />
            ) : error ? (
              <ErrorState
                title="Lỗi tải dữ liệu thanh toán"
                description={error}
                onRetry={() => fetchPayments(undefined, { forceRefresh: true })}
              />
            ) : payments.length === 0 ? (
              <EmptyState
                title={
                  activeTab === 'reconciliation'
                    ? 'Không có giao dịch nào cần đối soát.'
                    : 'Chưa có giao dịch phù hợp.'
                }
                actionText={
                  searchQuery.trim() || statusFilter !== 'ALL' || channelFilter !== 'ALL' ? 'Xóa bộ lọc' : undefined
                }
                onAction={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                  setChannelFilter('ALL');
                  setCurrentPage(1);
                }}
              />
            ) : (
              <div
                className={`rounded-2xl bg-white border border-slate-200 shadow-subtle overflow-hidden transition-opacity duration-200 ${
                  isFetching ? 'opacity-60 pointer-events-none' : 'opacity-100'
                }`}
              >
                <div className="overflow-x-auto">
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

                <TablePagination
                  page={currentPage}
                  totalPages={totalPages}
                  totalCount={totalCount}
                  itemLabel="giao dịch"
                  onPageChange={setCurrentPage}
                />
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
    <Suspense
      fallback={
        <AdminShell title="Thanh toán" isLoading={true}>
          <div className="space-y-5">
            <PageHeaderSkeleton actionWidths={['w-24']} />
            <PaymentsLoadingSkeleton />
          </div>
        </AdminShell>
      }
    >
      <PaymentsContent />
    </Suspense>
  );
}
