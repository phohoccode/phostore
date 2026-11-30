'use client';

import React, { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Package,
  Search,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { KpiCard } from '@/components/KpiCard';
import { PurchaseStatusBadge, DeliveryStatusBadge } from '@/components/StatusBadge';

const FulfillmentDetailDrawer = dynamic(
  () => import('@/components/FulfillmentDetailDrawer').then((m) => m.FulfillmentDetailDrawer),
  { ssr: false },
);
import {
  FulfillmentLoadingSkeleton,
  FulfillmentTableSkeleton,
  PageHeaderSkeleton,
} from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { TablePagination } from '@/components/TablePagination';
import { friendlyError } from '@/lib/admin-feedback';
import { formatShortDateTimeVi } from '@/lib/formatters';
import { FulfillmentUiRow } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { fulfillmentView } from '@/lib/order-view';
import { useFulfillmentData, type FulfillmentChannel } from '@/lib/use-fulfillment-data';
import {
  parsePositiveInt,
  useAdminListController,
  serializeOperationsListUrl,
  validAdminChannel,
  ADMIN_CHANNELS,
} from '@/lib/admin-list-controller';
import { useDetailRequest } from '@/lib/use-detail-request';

const VALID_FULFILLMENT_STATUSES = new Set<string>([
  'ALL',
  'NOT_STARTED',
  'QUEUED',
  'PURCHASING',
  'RECONCILING',
  'PURCHASE_FAILED',
  'READY_TO_DELIVER',
  'DELIVERING',
  'DELIVERED',
  'DELIVERY_FAILED',
  'DELIVERY_UNCERTAIN',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function FulfillmentContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges, updateBadges } = useAdminBadges();

  const tabParam = searchParams.get('tab') === 'reconciliation' ? 'reconciliation' : 'all';
  const rawStatus = searchParams.get('status') ?? 'ALL';
  const statusParam = VALID_FULFILLMENT_STATUSES.has(rawStatus) ? rawStatus : 'ALL';
  const orderParam = searchParams.get('order')?.trim() || '';
  const orderIdParam = searchParams.get('orderId')?.trim() || '';
  const searchParam = searchParams.get('search') ?? '';
  const pageParam = parsePositiveInt(searchParams.get('page'), 1);
  const rawChannel = searchParams.get('channel') ?? 'ALL';
  const channelParam = validAdminChannel(rawChannel, ADMIN_CHANNELS, 'ALL') as FulfillmentChannel;

  const {
    search: searchQuery,
    setSearch: setSearchQuery,
    debouncedSearch: debouncedSearchQuery,
    page: currentPage,
    setPage: setCurrentPage,
    filters,
    setFilter,
  } = useAdminListController<{
    activeTab: 'all' | 'reconciliation';
    statusFilter: string;
    channelFilter: FulfillmentChannel;
  }>({
    initial: {
      search: searchParam || orderParam,
      page: pageParam,
      filters: {
        activeTab: tabParam,
        statusFilter: statusParam,
        channelFilter: channelParam,
      },
    },
    currentQuery: searchParams.toString(),
    pathname: '/admin/fulfillment',
    replace: router.replace,
    serialize: (state) =>
      serializeOperationsListUrl({
        activeTab: state.filters.activeTab,
        statusFilter: state.filters.statusFilter,
        channelFilter: state.filters.channelFilter,
        search: state.debouncedSearch,
        page: state.page,
        order: orderParam,
        includeOrderId: orderIdParam,
      }),
  });
  const { activeTab, statusFilter, channelFilter } = filters;
  const {
    rows,
    totalCount,
    metrics,
    health,
    isLoading,
    isFetching,
    hasResolvedQuery,
    error,
    hasLoaded,
    fetchFulfillments,
    invalidateCache,
  } = useFulfillmentData({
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
  const pageSize = 15;
  const [selectedRow, setSelectedRow] = useState<FulfillmentUiRow | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);
  const detailRequests = useDetailRequest();
  const handledDeepLinkRef = useRef<string>('');
  useEffect(
    () => () => {
      handledDeepLinkRef.current = '';
    },
    [],
  );

  const loadDetailById = useCallback(
    async (orderId: string, optimisticRow?: FulfillmentUiRow) => {
      const request = detailRequests.begin();
      setSelectedRow(
        optimisticRow
          ? { ...optimisticRow, detailLoading: true, detailError: null }
          : {
              id: orderId,
              orderId,
              publicCode: orderParam || '—',
              productTitle: 'Đang tải...',
              customerTg: null,
              quantity: 0,
              amountVnd: null,
              paymentState: '',
              purchaseState: 'UNKNOWN',
              deliveryState: 'UNKNOWN',
              mode: 'TEST',
              needsAttention: false,
              safeReasonCode: null,
              attempts: 0,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              timeline: [],
              detailLoading: true,
              detailError: null,
            },
      );
      setIsDrawerOpen(true);

      try {
        const detail = await dataProvider.getFulfillment(orderId, { signal: request.signal });
        if (!request.isCurrent()) return;
        setSelectedRow({
          ...fulfillmentView(detail),
          detailLoading: false,
          detailError: null,
        });
        setDeepLinkNotice(null);
      } catch (err) {
        if (!request.isCurrent()) return;
        if (handleAuthError(err)) return;
        if (!optimisticRow) {
          setIsDrawerOpen(false);
          setSelectedRow(null);
          setDeepLinkNotice(
            `Không tìm thấy bản ghi vận hành cho đơn hàng được liên kết (${orderParam || orderId}).`,
          );
          return;
        }
        setSelectedRow((current) =>
          current?.orderId === orderId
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
    [dataProvider, handleAuthError, orderParam, detailRequests],
  );

  // Auto-open drawer from ?orderId=<uuid> or ?order=<publicCode>
  useEffect(() => {
    const deepKey = orderIdParam || orderParam;
    if (!deepKey) {
      handledDeepLinkRef.current = '';
      setDeepLinkNotice(null);
      return;
    }
    if (handledDeepLinkRef.current === deepKey) return;

    if (orderIdParam && UUID_REGEX.test(orderIdParam)) {
      handledDeepLinkRef.current = deepKey;
      const existing = rows.find((r) => r.orderId === orderIdParam);
      void loadDetailById(orderIdParam, existing);
      return;
    }

    if (!hasResolvedQuery || isFetching || error || isLoading || !orderParam) return;
    const match = rows.find((r) => r.publicCode.toUpperCase() === orderParam.toUpperCase());
    handledDeepLinkRef.current = deepKey;
    if (match) {
      setDeepLinkNotice(null);
      void loadDetailById(match.orderId, match);
    } else if (!error) {
      setDeepLinkNotice(`Không tìm thấy đơn vận hành cho mã đơn ${orderParam}.`);
    }
  }, [
    orderIdParam,
    orderParam,
    rows,
    isLoading,
    isFetching,
    hasResolvedQuery,
    error,
    loadDetailById,
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <AdminShell title="Vận hành" isLoading={isLoading}>
      <div className="space-y-5">
        <PageHeader
          title="Vận hành & Giao hàng"
          subtitle={`Tiến trình mua hàng nhà cung cấp và chuyển giao cho khách`}
          actions={
            <button
              type="button"
              onClick={() => {
                void fetchFulfillments(undefined, { forceRefresh: true });
                void refreshBadges({ force: true });
              }}
              disabled={isLoading || isFetching}
              className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isFetching ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          }
        />

        {deepLinkNotice && (
          <div className="p-3 rounded-none bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
            <span>{deepLinkNotice}</span>
            <button
              type="button"
              onClick={() => {
                setDeepLinkNotice(null);
                setSearchQuery('');
                router.replace('/admin/fulfillment', { scroll: false });
              }}
              className="control-text font-semibold text-amber-800 hover:underline shrink-0 dark:text-amber-400 justify-center"
            >
              Xem tất cả
            </button>
          </div>
        )}

        {!hasLoaded && isLoading && <FulfillmentLoadingSkeleton />}

        {!hasLoaded && !isLoading && error && (
          <ErrorState
            title="Lỗi tải dữ liệu vận hành đơn"
            description={error}
            onRetry={() => fetchFulfillments()}
          />
        )}

        {hasLoaded && (
          <>
            {/* 4 KPI Cards synced to canonical FulfillmentMetrics & FulfillmentHealth */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Đã mua thành công"
                value={metrics ? String(metrics.purchasedCount) : '—'}
                subtext={
                  health
                    ? `Chờ mua: ${health.purchaseQueued} · Đối soát mua: ${health.purchaseReconciling}`
                    : 'Đã mua từ đối tác'
                }
                icon={Package}
                variant="default"
              />
              <KpiCard
                title="Đã giao sản phẩm"
                value={metrics ? String(metrics.deliveredCount) : '—'}
                subtext={
                  health
                    ? `Chờ giao: ${health.deliveryQueued} · Đã trả chưa giao: ${health.paidUndeliveredCount ?? 0}`
                    : 'Đã gửi cho khách'
                }
                icon={CheckCircle2}
                variant="success"
              />
              <KpiCard
                title="Cần can thiệp"
                value={metrics ? String(metrics.reviewCount) : '—'}
                subtext={
                  metrics && health
                    ? `Giao lỗi / chưa rõ: ${metrics.deliveryFailureCount} · Đơn dừng xử lý: ${health.deadLetterCount ?? 0}`
                    : 'Cần kiểm tra'
                }
                icon={AlertTriangle}
                variant={metrics && metrics.reviewCount > 0 ? 'warning' : 'default'}
              />
              <KpiCard
                title="Tự động mua & giao hàng"
                value={
                  health
                    ? health.livePurchaseEnabled
                      ? 'Đang hoạt động'
                      : health.mode === 'TEST'
                        ? 'Kiểm thử'
                        : 'Chưa bật mua'
                    : '—'
                }
                subtext={
                  health
                    ? `Chưa rõ kết quả giao: ${health.deliveryUncertain} · Đơn chờ lâu nhất: ${health.oldestPendingSeconds ?? 0} giây`
                    : '—'
                }
                icon={Clock}
                variant={health && health.deliveryUncertain > 0 ? 'warning' : 'default'}
              />
            </div>

            {/* Tabs, Search & Filter (Inline Toolbar) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-none dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('activeTab', 'all');
                      setCurrentPage(1);
                    }}
                    className={`control-compact px-3 text-xs font-semibold transition-all justify-center ${
                      activeTab === 'all'
                        ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Tất cả đơn
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('activeTab', 'reconciliation');
                      setCurrentPage(1);
                    }}
                    className={`control-compact px-3 text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      activeTab === 'reconciliation'
                        ? 'bg-white text-amber-800 dark:bg-slate-900 dark:text-amber-400'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>Cần xử lý & Đối soát</span>
                    {metrics && metrics.reviewCount > 0 && (
                      <span className="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-none text-[10px] font-bold leading-none bg-amber-100 text-amber-800 tabular-nums dark:bg-amber-900/60 dark:text-amber-300">
                        {metrics.reviewCount}
                      </span>
                    )}
                  </button>
                </div>

                <span className="text-xs text-slate-500 font-medium dark:text-slate-400">
                  Tổng:{' '}
                  <strong className="text-slate-800 tabular-nums dark:text-slate-200">
                    {totalCount}
                  </strong>{' '}
                  bản ghi
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative min-w-[240px] max-w-sm flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm mã đơn, tên sản phẩm..."
                    aria-label="Tìm đơn vận hành"
                    className="form-field w-full pl-9 pr-3 bg-slate-50 border border-slate-200 text-xs text-slate-900 transition-colors dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={activeTab === 'reconciliation' ? 'ALL' : statusFilter}
                    disabled={activeTab === 'reconciliation'}
                    aria-label="Lọc trạng thái vận hành"
                    onChange={(e) => {
                      setFilter('statusFilter', e.target.value);
                      setCurrentPage(1);
                    }}
                    className="form-field bg-slate-50 border border-slate-200 px-3 text-xs text-slate-700 font-medium transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">
                      {activeTab === 'reconciliation'
                        ? 'Tất cả đơn cần can thiệp'
                        : 'Tất cả trạng thái'}
                    </option>
                    <option value="NOT_STARTED">Chưa bắt đầu mua</option>
                    <option value="QUEUED">Chờ mua</option>
                    <option value="PURCHASING">Đang mua đối tác</option>
                    <option value="RECONCILING">Cần đối soát mua</option>
                    <option value="PURCHASE_FAILED">Mua thất bại</option>
                    <option value="READY_TO_DELIVER">Đã mua · Chờ giao</option>
                    <option value="DELIVERING">Đang giao hàng</option>
                    <option value="DELIVERED">Đã giao khách</option>
                    <option value="DELIVERY_FAILED">Giao thất bại</option>
                    <option value="DELIVERY_UNCERTAIN">Chưa rõ kết quả giao</option>
                  </select>
                  <select
                    value={channelFilter}
                    aria-label="Lọc kênh bán hàng"
                    onChange={(e) => {
                      setFilter('channelFilter', e.target.value as FulfillmentChannel);
                      setCurrentPage(1);
                    }}
                    className="form-field bg-slate-50 border border-slate-200 px-3 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">Tất cả kênh</option>
                    <option value="TELEGRAM_QR">Telegram Bot</option>
                    <option value="TELEGRAM_STARS">Telegram Stars</option>
                    <option value="WEBSITE">Website</option>
                    <option value="UNKNOWN">Kênh chưa xác định</option>
                  </select>
                </div>
              </div>
            </div>

            {isLoading && rows.length === 0 ? (
              <FulfillmentTableSkeleton rows={8} />
            ) : error ? (
              <ErrorState
                title="Lỗi tải dữ liệu thực hiện đơn"
                description={error}
                onRetry={() => fetchFulfillments(undefined, { forceRefresh: true })}
              />
            ) : rows.length === 0 ? (
              <EmptyState
                title={
                  activeTab === 'reconciliation'
                    ? 'Không có đơn vận hành nào cần can thiệp.'
                    : 'Chưa có đơn phù hợp.'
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
                className={`rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none overflow-hidden transition-opacity duration-200 ${
                  isFetching ? 'opacity-60 pointer-events-none' : 'opacity-100'
                }`}
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/50 border-b border-slate-200/70 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap dark:bg-slate-800/40 dark:border-slate-800 dark:text-slate-400">
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Mã đơn
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Sản phẩm
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">
                          SL
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Mua từ nguồn
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Giao hàng
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                          Thời gian
                        </th>
                        <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          Chi tiết
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                      {rows.map((r) => (
                        <tr
                          key={r.id}
                          onClick={() => void loadDetailById(r.orderId, r)}
                          className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                            r.needsAttention ? 'bg-amber-50/20 dark:bg-amber-950/20' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3.5 font-mono font-semibold text-brand-700 dark:text-brand-400 whitespace-nowrap">
                            {r.publicCode}
                          </td>
                          <td
                            className="py-2.5 px-3.5 font-medium text-slate-800 dark:text-slate-200 max-w-[200px] truncate"
                            title={r.productTitle}
                          >
                            {r.productTitle}
                          </td>
                          <td className="py-2.5 px-3.5 text-center font-bold text-slate-900 dark:text-white tabular-nums">
                            {r.quantity}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <PurchaseStatusBadge status={r.purchaseState} />
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <DeliveryStatusBadge
                              status={r.deliveryState}
                              channel={r.deliveryChannel}
                              readyToDownload={r.readyToDownload}
                            />
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1 font-medium">
                              <span>Kênh:</span>
                              <span
                                className={
                                  r.deliveryChannel === 'WEBSITE'
                                    ? 'text-brand-700 font-semibold dark:text-brand-400'
                                    : r.deliveryChannel === 'TELEGRAM'
                                      ? 'text-sky-700 font-semibold dark:text-sky-400'
                                      : 'text-slate-400 italic'
                                }
                              >
                                {r.deliveryChannel === 'WEBSITE'
                                  ? 'Website'
                                  : r.deliveryChannel === 'TELEGRAM'
                                    ? 'Telegram'
                                    : 'Chưa rõ kênh'}
                              </span>
                            </p>
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatShortDateTimeVi(r.updatedAt)}
                          </td>
                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void loadDetailById(r.orderId, r);
                              }}
                              className="control-text text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 font-semibold text-xs inline-flex items-center gap-0.5"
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
                  itemLabel="đơn"
                  onPageChange={setCurrentPage}
                />
              </div>
            )}
          </>
        )}

        {selectedRow && (
          <FulfillmentDetailDrawer
            fulfillment={selectedRow}
            isOpen={isDrawerOpen}
            onClose={() => {
              detailRequests.cancel();
              setIsDrawerOpen(false);
            }}
            onRetryDetail={(id) => loadDetailById(id, selectedRow)}
            onFulfillmentUpdated={async (id, refreshDetail) => {
              invalidateCache();
              await Promise.allSettled([
                fetchFulfillments(undefined, { forceRefresh: true }),
                refreshBadges({ force: true }),
                refreshDetail ? loadDetailById(id, selectedRow) : Promise.resolve(),
              ]);
            }}
          />
        )}
      </div>
    </AdminShell>
  );
}

export default function FulfillmentPage() {
  return (
    <Suspense
      fallback={
        <AdminShell title="Vận hành" isLoading={true}>
          <div className="space-y-5">
            <PageHeaderSkeleton actionWidths={['w-24']} />
            <FulfillmentLoadingSkeleton />
          </div>
        </AdminShell>
      }
    >
      <FulfillmentContent />
    </Suspense>
  );
}
