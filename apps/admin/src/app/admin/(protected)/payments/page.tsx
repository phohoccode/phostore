'use client';

import React, { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  CreditCard,
  Search,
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
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminPayment, PaymentState } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useListQuery, useListUrlSync } from '@/lib/use-list-query';
import { friendlyError } from '@/lib/admin-feedback';
import { usePaymentsData, type PaymentChannel } from '@/lib/use-payments-data';
import { useDetailRequest } from '@/lib/use-detail-request';
import { paymentView } from '@/lib/order-view';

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

  const {
    search: searchQuery,
    setSearch: setSearchQuery,
    debouncedSearch: debouncedSearchQuery,
    page: currentPage,
    setPage: setCurrentPage,
    filters,
    setFilter,
    restore,
  } = useListQuery<{
    activeTab: 'all' | 'reconciliation';
    statusFilter: PaymentState | 'ALL';
    channelFilter: PaymentChannel;
  }>(searchParam || orderParam, pageParam, {
    activeTab: tabParam,
    statusFilter: statusParam,
    channelFilter: channelParam,
  });
  const { activeTab, statusFilter, channelFilter } = filters;
  const {
    payments,
    totalCount,
    summary,
    isLoading,
    isFetching,
    hasResolvedQuery,
    error,
    hasLoaded,
    fetchPayments,
  } = usePaymentsData({
    dataProvider,
    handleAuthError,
    updateBadges,
    activeTab,
    statusFilter,
    channelFilter,
    search: debouncedSearchQuery,
    page: currentPage,
    pageSize: 15,
  });
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<AdminPayment | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const pageSize = 15;
  const detailRequests = useDetailRequest();
  const handledDeepLinkRef = useRef<string>('');
  useEffect(
    () => () => {
      handledDeepLinkRef.current = '';
    },
    [],
  );

  const next = new URLSearchParams();
  if (activeTab === 'reconciliation') next.set('tab', 'reconciliation');
  if (activeTab === 'all' && statusFilter !== 'ALL') next.set('status', statusFilter);
  if (channelFilter !== 'ALL') next.set('channel', channelFilter);
  if (debouncedSearchQuery.trim()) next.set('search', debouncedSearchQuery.trim());
  if (currentPage > 1) next.set('page', String(currentPage));
  if (orderParam && debouncedSearchQuery.trim() === orderParam) next.set('order', orderParam);

  useListUrlSync({
    pathname: '/admin/payments',
    currentQuery: searchParams.toString(),
    nextQuery: next.toString(),
    restore: () =>
      restore(searchParam || orderParam, pageParam, {
        activeTab: tabParam,
        statusFilter: statusParam,
        channelFilter: channelParam,
      }),
    replace: router.replace,
  });

  const handleOpenDetail = useCallback(
    async (payment: AdminPayment) => {
      const request = detailRequests.begin();
      setSelectedPayment({ ...payment, detailLoading: true, detailError: null });
      setIsDrawerOpen(true);
      try {
        const detail = await dataProvider.getPayment(payment.id, { signal: request.signal });
        if (!request.isCurrent()) return;
        setSelectedPayment({
          ...paymentView(detail),
          detailLoading: false,
          detailError: null,
        });
      } catch (err) {
        if (!request.isCurrent()) return;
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
      } finally {
        request.finish();
      }
    },
    [dataProvider, handleAuthError, detailRequests],
  );

  // Auto-open matching payment drawer when arriving via ?order=<publicCode>
  useEffect(() => {
    if (!orderParam) {
      handledDeepLinkRef.current = '';
      setDeepLinkNotice(null);
      return;
    }
    if (
      !hasResolvedQuery ||
      isFetching ||
      error ||
      isLoading ||
      handledDeepLinkRef.current === orderParam
    )
      return;
    const match = payments.find((p) => p.orderCode.toUpperCase() === orderParam.toUpperCase());
    handledDeepLinkRef.current = orderParam;
    if (match) {
      setDeepLinkNotice(null);
      void handleOpenDetail(match);
    } else if (!error) {
      setDeepLinkNotice(`Không tìm thấy giao dịch thanh toán cho mã đơn ${orderParam}.`);
    }
  }, [orderParam, payments, isLoading, isFetching, hasResolvedQuery, error, handleOpenDetail]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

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
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isFetching ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          }
        />

        {deepLinkNotice && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
            <span>{deepLinkNotice}</span>
            <button
              type="button"
              onClick={() => {
                setDeepLinkNotice(null);
                setSearchQuery('');
                router.replace('/admin/payments', { scroll: false });
              }}
              className="font-semibold text-amber-800 hover:underline shrink-0 dark:text-amber-400"
            >
              Xem tất cả
            </button>
          </div>
        )}

        {!hasLoaded && isLoading && <PaymentsLoadingSkeleton />}

        {!hasLoaded && !isLoading && error && (
          <ErrorState
            title="Lỗi tải dữ liệu thanh toán"
            description={error}
            onRetry={() => fetchPayments()}
          />
        )}

        {hasLoaded && (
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
                  summary ? `Tổng thu: ${formatCurrencyVnd(summary.totalCollectedVnd)}` : '—'
                }
                icon={CheckCircle2}
                variant="success"
              />
              <KpiCard
                title="Đang chờ thanh toán"
                value={summary ? String(summary.pendingCount) : '—'}
                subtext={
                  summary ? `Giá trị chờ: ${formatCurrencyVnd(summary.pendingAmountVnd)}` : '—'
                }
                icon={Clock}
                variant={summary && summary.pendingCount > 0 ? 'default' : 'default'}
              />
              <KpiCard
                title="Cần đối soát / Lỗi"
                value={summary ? String(summary.reviewCount) : '—'}
                subtext={summary ? `Trong đó FAILED: ${summary.failedCount} · Đối soát payOS` : '—'}
                icon={AlertTriangle}
                variant={summary && summary.reviewCount > 0 ? 'warning' : 'default'}
              />
            </div>

            {/* Filters, Tabs & Search */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-subtle space-y-3 dark:bg-slate-900 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 p-0.5 bg-slate-100 rounded-xl dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('activeTab', 'all');
                      setCurrentPage(1);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all ${
                      activeTab === 'all'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Tất cả{summary ? ` (${summary.totalCount})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('activeTab', 'reconciliation');
                      setCurrentPage(1);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      activeTab === 'reconciliation'
                        ? 'bg-white text-amber-800 shadow-xs dark:bg-slate-900 dark:text-amber-400'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>Hộp thư Đối soát</span>
                    {summary && summary.reviewCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 tabular-nums dark:bg-amber-900/60 dark:text-amber-300">
                        {summary.reviewCount}
                      </span>
                    )}
                  </button>
                </div>

                <span className="text-xs text-slate-500 font-medium dark:text-slate-400">
                  Hiển thị: <strong className="text-slate-800 tabular-nums dark:text-slate-200">{totalCount}</strong>{' '}
                  giao dịch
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
                    className="w-full h-9 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-brand-500 transition-colors dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-800"
                  />
                </div>

                <div className="flex items-center gap-2 justify-between">
                  <select
                    value={activeTab === 'reconciliation' ? 'ALL' : statusFilter}
                    disabled={activeTab === 'reconciliation'}
                    aria-label="Lọc trạng thái thanh toán"
                    onChange={(e) => {
                      setFilter('statusFilter', e.target.value as PaymentState | 'ALL');
                      setCurrentPage(1);
                    }}
                    className="h-9 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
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
                      setFilter('channelFilter', e.target.value as PaymentChannel);
                      setCurrentPage(1);
                    }}
                    className="h-9 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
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
                  searchQuery.trim() || statusFilter !== 'ALL' || channelFilter !== 'ALL'
                    ? 'Xóa bộ lọc'
                    : undefined
                }
                onAction={() => {
                  setSearchQuery('');
                  setFilter('statusFilter', 'ALL');
                  setFilter('channelFilter', 'ALL');
                  setCurrentPage(1);
                }}
              />
            ) : (
              <div
                className={`rounded-2xl bg-white border border-slate-200 shadow-subtle overflow-hidden transition-opacity duration-200 dark:bg-slate-900 dark:border-slate-800 ${
                  isFetching ? 'opacity-60 pointer-events-none' : 'opacity-100'
                }`}
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap dark:bg-slate-800/80 dark:border-slate-800 dark:text-slate-400">
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Mã đơn
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Sản phẩm
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          payOS Order
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          Số tiền
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Trạng thái
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Thời gian
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          Thao tác
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                      {payments.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => handleOpenDetail(p)}
                          className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                            p.needsReview ? 'bg-amber-50/20 dark:bg-amber-950/20' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3.5 font-mono font-semibold text-brand-700 dark:text-brand-400 whitespace-nowrap">
                            {p.orderCode}
                          </td>
                          <td
                            className="py-2.5 px-3.5 font-medium text-slate-800 dark:text-slate-200 max-w-[200px] truncate"
                            title={p.productTitle}
                          >
                            {p.productTitle}
                          </td>
                          <td className="py-2.5 px-3.5 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {p.payosOrderCode ?? '—'}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                            {formatCurrencyVnd(p.amountVnd)}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <PaymentStatusBadge status={p.status} />
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatShortDateTimeVi(p.createdAt)}
                          </td>
                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleOpenDetail(p);
                              }}
                              className="text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 font-semibold text-xs inline-flex items-center gap-0.5"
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
            onClose={() => {
              detailRequests.cancel();
              setIsDrawerOpen(false);
            }}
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
