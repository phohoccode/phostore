'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  ShoppingBag,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  AlertCircle,
  Package,
  Calendar,
  Layers,
  ArrowRight,
  Download,
  Loader2,
  Link2,
} from 'lucide-react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import {
  fetchCustomerOrders,
  fetchCustomerConnections,
  downloadCustomerOrderZip,
  triggerBlobDownload,
  formatVnd,
  formatDateTime,
  getOrderStatusBadgeStyle,
  getChannelMeta,
  type CustomerOrderItem,
  type CustomerOrderFilters,
  type CustomerConnectionsData,
} from '@/lib/customer-dashboard-client';
import { customerOrdersQueryCache, createQueryKey } from '@/lib/query-cache';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { getCustomerAuthGeneration } from '@/lib/customer-auth-client';
import { OrdersListSkeleton } from '@/components/customer-auth/account-skeletons';

const STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'DELIVERED', label: 'Sẵn sàng tải (Đã giao)' },
  { value: 'PAID', label: 'Đã thanh toán' },
  { value: 'PROCESSING', label: 'Đang xử lý / Đang cấp' },
  { value: 'PENDING_PAYMENT', label: 'Chờ thanh toán' },
  { value: 'ATTENTION', label: 'Cần hỗ trợ / Đối soát' },
  { value: 'CANCELING', label: 'Đang hủy' },
  { value: 'CANCELED', label: 'Đã hủy' },
  { value: 'EXPIRED', label: 'Hết hạn' },
];

export default function CustomerOrdersPage() {
  const { session } = useCustomerAuth();
  if (!session?.authenticated || !session.customerId || !session.csrfToken)
    return <OrdersListSkeleton />;
  const scope = `${session.customerId}:${session.csrfToken}`;
  return <CustomerOrdersContent key={scope} scope={scope} />;
}

function CustomerOrdersContent({ scope }: { scope: string }) {
  const initialKey = createQueryKey('customer_orders', {
    scope,
    page: 1,
    limit: 10,
  });
  const cachedInitial = customerOrdersQueryCache.get(initialKey);

  const [items, setItems] = useState<CustomerOrderItem[]>(() => cachedInitial?.data ?? []);
  const [page, setPage] = useState<number>(1);
  const [limit] = useState<number>(10);
  const [total, setTotal] = useState<number>(() => cachedInitial?.total ?? 0);
  const [hasNext, setHasNext] = useState<boolean>(() => (cachedInitial?.total ?? 0) > 10);
  const [selectedChannel, setSelectedChannel] = useState<'ALL' | 'WEBSITE' | 'TELEGRAM_QR'>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(() => !cachedInitial);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<{ code: string; message: string } | null>(
    null,
  );
  const [connections, setConnections] = useState<CustomerConnectionsData | null>(null);

  const orderRequestIdRef = React.useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Check Telegram link status
  useEffect(() => {
    let active = true;
    fetchCustomerConnections()
      .then((data) => {
        if (active) setConnections(data);
      })
      .catch(() => {
        // Silently ignore if connections endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  // Handle URL query parameters on initial client mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const statusParam = params.get('status');
      if (statusParam) {
        setSelectedStatus(statusParam);
      }
      const channelParam = params.get('channel');
      if (channelParam && (channelParam === 'WEBSITE' || channelParam === 'TELEGRAM_QR')) {
        setSelectedChannel(channelParam);
      }
    }
  }, []);

  const handleDownload = async (publicCode: string) => {
    if (downloadingCode) return;
    setDownloadingCode(publicCode);
    setDownloadError(null);
    try {
      const { filename, blob } = await downloadCustomerOrderZip(publicCode);
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setDownloadError({
        code: publicCode,
        message:
          err instanceof Error
            ? err.message
            : 'Tải xuống thất bại. Vui lòng kiểm tra lại đơn hàng.',
      });
    } finally {
      setDownloadingCode(null);
    }
  };

  const switchChannel = (channel: 'ALL' | 'WEBSITE' | 'TELEGRAM_QR') => {
    setSelectedChannel(channel);
    setPage(1);
    const nextKey = createQueryKey('customer_orders', {
      scope,
      page: 1,
      limit,
      channel: channel !== 'ALL' ? channel : undefined,
      status: selectedStatus || undefined,
    });
    const cached = customerOrdersQueryCache.get(nextKey);
    if (cached) {
      setItems(cached.data);
      setTotal(cached.total ?? cached.data.length);
      setHasNext((cached.total ?? cached.data.length) > limit);
      setIsLoading(false);
    }
  };

  const loadOrders = useCallback(
    async (targetPage: number, options?: { forceRefresh?: boolean }) => {
      const currentRequestId = ++orderRequestIdRef.current;
      const generation = getCustomerAuthGeneration();
      const queryKey = createQueryKey('customer_orders', {
        scope,
        page: targetPage,
        limit,
        channel: selectedChannel !== 'ALL' ? selectedChannel : undefined,
        status: selectedStatus || undefined,
      });

      const cached = customerOrdersQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh) {
        setItems(cached.data);
        setPage(targetPage);
        setTotal(cached.total ?? cached.data.length);
        setHasNext((cached.total ?? cached.data.length) > targetPage * limit);
        setIsLoading(false);
        return;
      }

      if (itemsRef.current.length === 0) {
        setIsLoading(true);
      }
      setIsFetching(true);
      setError(null);
      try {
        const filters: CustomerOrderFilters = {
          page: targetPage,
          limit,
        };
        if (selectedChannel !== 'ALL') {
          filters.channel = selectedChannel;
        }
        if (selectedStatus) {
          filters.status = selectedStatus;
        }

        const data = await fetchCustomerOrders(filters);
        if (
          currentRequestId !== orderRequestIdRef.current ||
          generation !== getCustomerAuthGeneration()
        )
          return;

        customerOrdersQueryCache.set(queryKey, data.items, data.total);
        setItems(data.items);
        setPage(data.page);
        setTotal(data.total);
        setHasNext(data.hasNext);
        setIsLoading(false);
      } catch (err) {
        if (
          currentRequestId !== orderRequestIdRef.current ||
          generation !== getCustomerAuthGeneration()
        )
          return;
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách đơn hàng. Vui lòng thử lại.',
        );
        setIsLoading(false);
      } finally {
        if (currentRequestId === orderRequestIdRef.current) {
          setIsFetching(false);
        }
      }
    },
    [limit, selectedChannel, selectedStatus, scope],
  );

  useEffect(() => {
    void loadOrders(page);
  }, [page, loadOrders]);

  // Client-side quick filter for public code or product title if user types in search
  const displayedItems = useMemo(() => {
    if (!searchQuery.trim()) return items;
    const query = searchQuery.trim().toLowerCase();
    return items.filter(
      (item) =>
        item.publicCode.toLowerCase().includes(query) ||
        item.productTitle.toLowerCase().includes(query),
    );
  }, [items, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || (newPage > totalPages && !hasNext)) return;
    setPage(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isTelegramLinked = connections?.items.some(
    (c) => (c.provider === 'TELEGRAM_BOT' || c.provider === 'TELEGRAM_OIDC') && c.linked,
  );

  return (
    <AccountShell
      title="Đơn hàng & Bản quyền"
      description="Quản lý, tra cứu toàn bộ đơn hàng hợp nhất và tải tệp bản quyền số đã cấp phát."
    >
      <div className="space-y-6">
        {/* Telegram Integration Notice if not linked */}
        {!isTelegramLinked && (
          <div className="border-l-2 border-[#2AABEE] bg-sky-50/40 pl-4 py-3 pr-3 text-xs text-sky-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Link2 className="h-4 w-4 text-[#2AABEE] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sky-950">Đồng bộ đơn hàng qua Telegram Bot</p>
                <p className="text-sky-800 text-[11px] mt-0.5 leading-relaxed">
                  Nếu bạn đã từng đặt mua qua Telegram Bot @phohaccodeshop_bot, hãy liên kết tài
                  khoản để toàn bộ đơn hàng và tài nguyên được đồng bộ tại đây.
                </p>
              </div>
            </div>
            <Link
              href="/account/connections"
              className="inline-flex items-center justify-center gap-1.5 shrink-0 rounded-xl bg-[#2AABEE] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition self-start sm:self-center"
            >
              <span>Liên kết ngay</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {/* Flat Toolbar: Channel Filter, Quick Filter Tabs & Search */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Quick Filter: Channels & Ready to download view */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Channel Tabs */}
            <div className="flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => switchChannel('ALL')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedChannel === 'ALL'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => switchChannel('WEBSITE')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedChannel === 'WEBSITE'
                    ? 'bg-white text-emerald-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Website
              </button>
              <button
                type="button"
                onClick={() => switchChannel('TELEGRAM_QR')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedChannel === 'TELEGRAM_QR'
                    ? 'bg-white text-[#0088cc] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Telegram Bot
              </button>
            </div>
          </div>

          {/* Status Select & Search */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative min-w-[180px]">
              <select
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setPage(1);
                }}
                className="w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 py-2 pr-8 text-xs font-medium text-slate-700 shadow-2xs focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                aria-label="Lọc theo trạng thái đơn hàng"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Filter className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            </div>

            <div className="relative min-w-[220px]">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã đơn hoặc tên sản phẩm..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 pl-8 text-xs text-slate-800 placeholder-slate-400 shadow-2xs focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            </div>
          </div>
        </div>

        {/* Order Items List */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Danh sách đơn hàng
                {!isLoading && (
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    ({total} đơn hàng ghi nhận)
                  </span>
                )}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void loadOrders(page, { forceRefresh: true })}
              disabled={isLoading || isFetching}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-50 transition"
              title="Làm mới danh sách"
            >
              <RotateCcw className={`h-3 w-3 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>

          {isLoading && items.length === 0 ? (
            <div className="divide-y divide-slate-200/70 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between px-1"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200" />
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="h-4 w-48 rounded bg-slate-200" />
                        <div className="h-5 w-24 rounded-full bg-slate-200" />
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-3 w-20 rounded bg-slate-200" />
                        <div className="h-3 w-16 rounded bg-slate-200" />
                        <div className="h-4 w-24 rounded bg-slate-200" />
                        <div className="h-3 w-28 rounded bg-slate-200" />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 self-end sm:self-center">
                    <div className="text-right space-y-1">
                      <div className="h-4 w-24 rounded bg-slate-200" />
                      <div className="h-2.5 w-16 rounded bg-slate-200" />
                    </div>
                    <div className="h-8 w-20 rounded-xl bg-slate-200" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="my-6 flex flex-col items-center justify-center border-l-2 border-rose-500 bg-rose-50/50 p-6 text-center">
              <AlertCircle className="h-8 w-8 text-rose-500" />
              <h4 className="mt-2 text-sm font-bold text-rose-800">Không thể tải dữ liệu</h4>
              <p className="mt-1 text-xs text-rose-600 max-w-md">{error}</p>
              <button
                type="button"
                onClick={() => void loadOrders(page, { forceRefresh: true })}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="py-16 text-center">
              <ShoppingBag className="mx-auto h-12 w-12 text-slate-300" />
              <h4 className="mt-3 text-base font-bold text-slate-800">Không tìm thấy đơn hàng</h4>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                {searchQuery || selectedStatus || selectedChannel !== 'ALL'
                  ? 'Không có đơn hàng nào khớp với điều kiện lọc hiện tại. Hãy thử thay đổi bộ lọc.'
                  : 'Bạn chưa có đơn hàng nào trên PhoStore. Mọi đơn hàng tạo trên Web hoặc Telegram Bot sẽ hiển thị tại đây.'}
              </p>
              <div className="mt-5">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-600 transition"
                >
                  <span>Khám phá sản phẩm ngay</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div
              className={`divide-y divide-slate-200/70 transition-opacity duration-200 ${
                isFetching ? 'opacity-60 pointer-events-none' : 'opacity-100'
              }`}
            >
              {displayedItems.map((order) => {
                const statusMeta = getOrderStatusBadgeStyle(order.state);
                const channelMeta = getChannelMeta(order.salesChannel);
                const isDownloadingThis = downloadingCode === order.publicCode;
                const hasErrorThis = downloadError?.code === order.publicCode;

                return (
                  <div
                    key={order.publicCode}
                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 hover:bg-slate-50/70 px-1 transition sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 font-bold text-sm border border-brand-200/80">
                        <Package className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/account/orders/${order.publicCode}`}
                            className="text-sm font-bold text-slate-900 hover:text-brand-600 transition"
                          >
                            {order.productTitle}
                          </Link>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                            {order.statusLabel}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono text-slate-700">#{order.publicCode}</span>
                          <span className="text-slate-300">•</span>
                          <span>Số lượng: {order.quantity}</span>
                          <span className="text-slate-300">•</span>
                          <span
                            className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium border ${channelMeta.badgeClass}`}
                          >
                            {channelMeta.label}
                          </span>
                          <span className="text-slate-300">•</span>
                          <span>{formatDateTime(order.createdAt)}</span>
                        </div>

                        {hasErrorThis && (
                          <p className="mt-1.5 text-xs text-rose-600 font-medium">
                            {downloadError.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 self-end sm:self-center">
                      <div className="text-right">
                        <span className="block text-sm font-bold text-slate-900 tabular-nums">
                          {formatVnd(order.amountVnd)}
                        </span>
                        <span className="block text-[11px] text-slate-400">Đã bao gồm VAT</span>
                      </div>

                      {order.state === 'DELIVERED' && (
                        <button
                          type="button"
                          onClick={() => handleDownload(order.publicCode)}
                          disabled={isDownloadingThis}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50 transition active:scale-95"
                          title="Tải gói dữ liệu bản quyền (.ZIP)"
                        >
                          {isDownloadingThis ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span className="hidden sm:inline">Đang tải...</span>
                            </>
                          ) : (
                            <>
                              <Download className="h-3.5 w-3.5" />
                              <span>Tải ZIP</span>
                            </>
                          )}
                        </button>
                      )}

                      <Link
                        href={`/account/orders/${order.publicCode}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
                      >
                        <span>Chi tiết</span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200/80 pt-4 text-xs text-slate-500">
              <div>
                Trang <span className="font-bold text-slate-800">{page}</span> trên{' '}
                <span className="font-bold text-slate-800">{totalPages}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1 || isFetching}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Trang trước</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page >= totalPages || isFetching || !hasNext}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  <span>Trang tiếp</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AccountShell>
  );
}
