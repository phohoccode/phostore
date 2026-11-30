'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { Users, Search, RefreshCw, ShieldCheck, ShoppingBag, Clock } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { CssCountUp } from '@/components/CssCountUp';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/Badge';
import { CustomersLoadingSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { TablePagination } from '@/components/TablePagination';
import { friendlyError } from '@/lib/admin-feedback';

const CustomerDetailDrawer = dynamic(
  () => import('@/components/CustomerDetailDrawer').then((m) => m.CustomerDetailDrawer),
  { ssr: false },
);
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminCustomer } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { customersQueryCache, createQueryKey } from '@/lib/query-cache';

type CustomerChannel = 'ALL' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';

export default function CustomersPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges } = useAdminBadges();

  const initialKey = createQueryKey('customers', {
    page: 1,
    limit: 25,
  });
  const cachedInitial = customersQueryCache.get(initialKey);

  const [customers, setCustomers] = useState<AdminCustomer[]>(() => cachedInitial?.data ?? []);
  const [totalCount, setTotalCount] = useState<number>(() => cachedInitial?.total ?? 0);
  const [page, setPage] = useState(1);
  const limit = 25;
  const [search, setSearch] = useState('');
  const [channel, setChannel] = useState<CustomerChannel>('ALL');
  const debouncedSearch = useDebouncedValue(search);

  const [isLoading, setIsLoading] = useState(() => !cachedInitial);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomer | null>(null);
  const [customerDetail, setCustomerDetail] = useState<Awaited<
    ReturnType<typeof dataProvider.getCustomer>
  > | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const hasLoadedCustomersRef = React.useRef(Boolean(cachedInitial));
  const previousSearchRef = React.useRef(debouncedSearch);
  const listRequestRef = React.useRef<AbortController | null>(null);
  const customerRequestIdRef = React.useRef(0);
  const detailRequestRef = React.useRef(0);

  const fetchCustomers = useCallback(
    async (signal?: AbortSignal, options?: { forceRefresh?: boolean }) => {
      const currentRequestId = ++customerRequestIdRef.current;
      listRequestRef.current?.abort();
      const controller = new AbortController();
      listRequestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

      const queryKey = createQueryKey('customers', {
        page,
        limit,
        search: debouncedSearch.trim() || undefined,
        channel: channel === 'ALL' ? undefined : channel,
      });

      const cached = customersQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh) {
        setCustomers(cached.data);
        setTotalCount(cached.total ?? cached.data.length);
        setIsLoading(false);
        hasLoadedCustomersRef.current = true;
        return;
      }

      if (customers.length === 0) {
        setIsLoading(true);
      }
      setIsFetching(true);
      setError(null);
      try {
        const res = await dataProvider.getCustomers(
          {
            page,
            limit,
            search: debouncedSearch.trim() || undefined,
            channel: channel === 'ALL' ? undefined : channel,
          },
          { signal: requestSignal },
        );

        if (requestSignal.aborted || currentRequestId !== customerRequestIdRef.current) return;

        const mapped: AdminCustomer[] = res.items.map((c) => ({
          id: c.customerRef,
          telegramId:
            c.telegramIdMasked ??
            (c.identityState === 'REDACTED' ? 'Đã ẩn thông tin cá nhân' : 'Chưa ghi nhận'),
          customerLabel: c.displayName,
          username: c.username ?? undefined,
          identityState: c.identityState,
          totalOrders: c.orderCount,
          totalSpentVnd: c.liveSpendVnd,
          lastOrderAt: c.createdAt,
          status: 'ACTIVE',
        }));

        customersQueryCache.set(queryKey, mapped, res.total);

        setCustomers(mapped);
        setTotalCount(res.total);
        hasLoadedCustomersRef.current = true;
        setIsLoading(false);
      } catch (err: unknown) {
        if (
          requestSignal.aborted ||
          currentRequestId !== customerRequestIdRef.current ||
          (err instanceof Error && err.name === 'AbortError')
        )
          return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      } finally {
        if (
          listRequestRef.current === controller &&
          currentRequestId === customerRequestIdRef.current
        ) {
          setIsFetching(false);
        }
      }
    },
    [dataProvider, page, limit, debouncedSearch, channel, customers.length, handleAuthError],
  );

  useEffect(() => {
    if (previousSearchRef.current !== debouncedSearch) {
      previousSearchRef.current = debouncedSearch;
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    const controller = new AbortController();
    fetchCustomers(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchCustomers, debouncedSearch, page]);

  const knownSpent = customers.every((customer) => customer.totalSpentVnd !== null);
  const totalSpentAll = knownSpent
    ? customers.reduce((acc, c) => acc + (c.totalSpentVnd ?? 0), 0)
    : null;
  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  const openCustomer = async (customer: AdminCustomer) => {
    const request = ++detailRequestRef.current;
    setSelectedCustomer(customer);
    setCustomerDetail(null);
    setDetailLoading(true);
    try {
      const detail = await dataProvider.getCustomer(customer.id);
      if (request === detailRequestRef.current) setCustomerDetail(detail);
    } catch (err) {
      if (request !== detailRequestRef.current) return;
      if (handleAuthError(err)) return;
      setError('Không thể tải chi tiết khách hàng.');
    } finally {
      if (request === detailRequestRef.current) setDetailLoading(false);
    }
  };

  return (
    <AdminShell title="Khách hàng" isLoading={isLoading}>
      <div className="space-y-5">
        <PageHeader
          title="Khách hàng"
          subtitle="Danh sách khách hàng, thống kê đơn hàng và bảo mật định danh"
          badge={totalCount > 0 ? `${totalCount} người dùng` : undefined}
          actions={
            <button
              type="button"
              onClick={() => {
                void fetchCustomers(undefined, { forceRefresh: true });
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

        {/* Search Toolbar (Inline Toolbar) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] max-w-sm flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
              }}
              placeholder="Tìm theo tên hiển thị, username hoặc ID..."
              className="form-field w-full pl-9 pr-3 bg-white/80 border border-slate-200/80 text-xs text-slate-900 placeholder:text-slate-400 transition-all dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 shadow-none"
            />
          </div>

          <div className="flex items-center gap-2 justify-between w-full sm:w-auto">
            <select
              value={channel}
              aria-label="Lọc kênh mua hàng"
              onChange={(e) => {
                setChannel(e.target.value as CustomerChannel);
                setPage(1);
              }}
              className="form-field bg-white/80 border border-slate-200/80 px-3 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-200 shadow-none"
            >
              <option value="ALL">Tất cả kênh</option>
              <option value="TELEGRAM_QR">Telegram Bot</option>
              <option value="TELEGRAM_STARS">Telegram Stars</option>
              <option value="WEBSITE">Website</option>
              <option value="UNKNOWN">Kênh chưa xác định</option>
            </select>
            <span className="text-xs text-slate-500 font-medium dark:text-slate-400">
              {isLoading ? (
                <span className="inline-block w-16 h-3.5 bg-slate-200 dark:bg-slate-800 animate-pulse rounded-none align-middle" />
              ) : (
                <>
                  Tìm thấy <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{totalCount}</strong> hồ
                  sơ
                </>
              )}
            </span>
          </div>
        </div>

        {/* Loading / Error / Empty States */}
        {isLoading && customers.length === 0 && <CustomersLoadingSkeleton rows={8} />}

        {!isLoading && error && (
          <ErrorState
            title="Không thể tải danh sách khách hàng"
            description={error}
            onRetry={() => fetchCustomers(undefined, { forceRefresh: true })}
          />
        )}

        {!isLoading && !error && customers.length === 0 && (
          <EmptyState
            title={search ? 'Không tìm thấy khách hàng' : 'Chưa có dữ liệu khách hàng'}
            description={search ? 'Thử tìm kiếm với từ khóa khác.' : undefined}
          />
        )}

        {customers.length > 0 && (
          <div className="space-y-4">
            {/* Quick Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-none bg-white/70 border border-slate-200/70 shadow-none flex items-center justify-between dark:bg-slate-900/70 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Tổng số khách hàng</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    <CssCountUp value={totalCount} />
                  </p>
                </div>
                <div className="w-10 h-10 rounded-none bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>

              <div className="p-4 rounded-none bg-white/70 border border-slate-200/70 shadow-none flex items-center justify-between dark:bg-slate-900/70 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Chi tiêu trang hiện tại</p>
                  <p className="text-2xl font-bold text-brand-700 dark:text-brand-400 tabular-nums mt-0.5">
                    <CssCountUp value={formatCurrencyVnd(totalSpentAll, 'Chưa xác định')} delayMs={50} />
                  </p>
                </div>
                <div className="w-10 h-10 rounded-none bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5" />
                </div>
              </div>
            </div>

            {/* Table */}
            <div
              className={`rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none overflow-hidden transition-opacity duration-200 ${
                isFetching ? 'opacity-60 pointer-events-none' : 'opacity-100'
              }`}
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/50 border-b border-slate-200/70 text-slate-500 font-semibold uppercase text-[10px] tracking-wider whitespace-nowrap dark:bg-slate-800/40 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Khách hàng</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Bảo mật</th>
                      <th className="py-2.5 px-3.5 text-center whitespace-nowrap">Số đơn</th>
                      <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Tổng chi tiêu</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Ngày tạo hồ sơ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                    {customers.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => void openCustomer(c)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            void openCustomer(c);
                          }
                        }}
                        tabIndex={0}
                        className="hover:bg-slate-50/70 focus-visible:bg-slate-50/80 dark:hover:bg-slate-800/70 dark:focus-visible:bg-slate-800/80 focus-visible:outline-hidden transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3.5 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {c.customerLabel}
                          {c.username && (
                            <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                              @{c.username.replace(/^@/, '')}
                            </div>
                          )}
                          {c.identityState === 'NOT_COLLECTED' && (
                            <div className="text-[11px] font-normal text-slate-400 dark:text-slate-500 mt-0.5">
                              Chưa có tên Telegram
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 align-middle whitespace-nowrap">
                          <StatusBadge
                            tone="neutral"
                            icon={<ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                          >
                            {c.identityState === 'REDACTED' ? 'Đã ẩn thông tin cá nhân' : 'ID che một phần'}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 px-3.5 text-center font-semibold text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {c.totalOrders}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-semibold text-brand-700 dark:text-brand-400 tabular-nums whitespace-nowrap">
                          {formatCurrencyVnd(c.totalSpentVnd, 'Chưa xác định')}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-500 dark:text-slate-400 text-[11px] tabular-nums whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 whitespace-nowrap">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{formatShortDateTimeVi(c.lastOrderAt)}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <TablePagination
                page={page}
                totalPages={totalPages}
                totalCount={totalCount}
                itemLabel="khách hàng"
                onPageChange={setPage}
              />
            </div>
          </div>
        )}
        {/* Customer Detail Drawer */}
        {selectedCustomer && (
          <CustomerDetailDrawer
            customer={selectedCustomer}
            customerDetail={customerDetail}
            isLoadingDetail={detailLoading}
            isOpen={Boolean(selectedCustomer)}
            onClose={() => {
              detailRequestRef.current++;
              setSelectedCustomer(null);
              setCustomerDetail(null);
            }}
          />
        )}
      </div>
    </AdminShell>
  );
}
