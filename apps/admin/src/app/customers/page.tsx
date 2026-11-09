'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  ShoppingBag,
  Clock,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { CustomersLoadingSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { CustomerDetailDrawer } from '@/components/CustomerDetailDrawer';
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminCustomer } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useDebouncedValue } from '@/lib/use-debounced-value';

export default function CustomersPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 25;
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomer | null>(null);
  const [customerDetail, setCustomerDetail] = useState<Awaited<
    ReturnType<typeof dataProvider.getCustomer>
  > | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const hasLoadedCustomersRef = React.useRef(false);
  const previousSearchRef = React.useRef(debouncedSearch);
  const detailRequestRef = React.useRef(0);

  const fetchCustomers = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await dataProvider.getCustomers(
          {
            page,
            limit,
            search: debouncedSearch.trim() || undefined,
          },
          { signal },
        );

        const mapped: AdminCustomer[] = res.items.map((c) => ({
          id: c.customerRef,
          telegramId:
            c.telegramIdMasked ??
            (c.identityState === 'REDACTED' ? 'Bảo mật PII' : 'Chưa ghi nhận'),
          customerLabel: c.displayName,
          username: c.username ?? undefined,
          identityState: c.identityState,
          totalOrders: c.orderCount,
          totalSpentVnd: c.liveSpendVnd,
          lastOrderAt: c.createdAt,
          status: 'ACTIVE',
        }));

        if (signal?.aborted) return;

        setCustomers(mapped);
        setTotalCount(res.total);
        hasLoadedCustomersRef.current = true;
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      }
    },
    [dataProvider, page, limit, debouncedSearch, handleAuthError],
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
              onClick={() => fetchCustomers()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          }
        />

        {/* Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs">
          <div className="relative min-w-[240px] max-w-sm flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
              }}
              placeholder="Tìm theo tên hiển thị, username hoặc ID..."
              className="w-full h-9 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 transition-all"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-medium">
              {isLoading ? (
                <span className="inline-block w-16 h-3.5 bg-slate-200 animate-pulse rounded align-middle" />
              ) : (
                <>
                  Tìm thấy <strong className="text-slate-800 font-mono tabular-nums">{totalCount}</strong> hồ sơ
                </>
              )}
            </span>
          </div>
        </div>

        {/* Loading / Error / Empty States */}
        {isLoading && <CustomersLoadingSkeleton rows={8} />}

        {!isLoading && error && (
          <ErrorState
            title="Không thể tải danh sách khách hàng"
            description={error}
            onRetry={() => fetchCustomers()}
          />
        )}

        {!isLoading && !error && customers.length === 0 && (
          <EmptyState
            title={search ? 'Không tìm thấy khách hàng' : 'Chưa có dữ liệu khách hàng'}
            description={search ? 'Thử tìm kiếm với từ khóa khác.' : undefined}
          />
        )}

        {!isLoading && !error && customers.length > 0 && (
          <div className="space-y-4">
            {/* Quick Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 font-medium">Tổng số khách hàng</p>
                  <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">{totalCount}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 font-medium">Chi tiêu trang hiện tại</p>
                  <p className="text-2xl font-bold text-brand-700 font-mono tabular-nums mt-0.5">
                    {formatCurrencyVnd(totalSpentAll, 'Chưa xác định')}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5" />
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto rounded-xl bg-white border border-slate-200 shadow-xs">
              <table className="w-full min-w-[560px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider whitespace-nowrap">
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Khách hàng</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Bảo mật</th>
                    <th className="py-2.5 px-3.5 text-center whitespace-nowrap">Số đơn</th>
                    <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Tổng chi tiêu</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Ngày tạo hồ sơ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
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
                      className="hover:bg-slate-50/70 focus-visible:bg-slate-50/80 focus-visible:outline-hidden transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-3.5 font-medium text-slate-900 whitespace-nowrap">
                        {c.customerLabel}
                        {c.username && (
                          <div className="text-[11px] font-mono font-normal text-slate-500 mt-0.5">
                            @{c.username.replace(/^@/, '')}
                          </div>
                        )}
                        {c.identityState === 'NOT_COLLECTED' && (
                          <div className="text-[11px] font-normal text-slate-400 mt-0.5">
                            Chưa có tên Telegram
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 border border-slate-200/60 px-2 py-0.5 rounded-full">
                          <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span className="whitespace-nowrap">
                            {c.identityState === 'REDACTED' ? 'PII đã ẩn' : 'ID che một phần'}
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-semibold text-slate-800 font-mono tabular-nums whitespace-nowrap">
                        {c.totalOrders}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-semibold text-brand-700 font-mono tabular-nums whitespace-nowrap">
                        {formatCurrencyVnd(c.totalSpentVnd, 'Chưa xác định')}
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-500 text-[11px] font-mono tabular-nums whitespace-nowrap">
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

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-1 px-1 text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  Trang {page} / {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 shadow-xs transition-colors"
                    aria-label="Trang trước"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 shadow-xs transition-colors"
                    aria-label="Trang kế tiếp"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {/* Customer Detail Drawer */}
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
      </div>
    </AdminShell>
  );
}
