'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Download,
  Package,
  ShoppingBag,
  RotateCcw,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Calendar,
  Layers,
  Loader2,
  Clock,
  HelpCircle,
  Send,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  Link2,
} from 'lucide-react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import {
  fetchCustomerOrders,
  downloadCustomerOrderZip,
  triggerBlobDownload,
  formatVnd,
  formatDateTime,
  getChannelMeta,
  getOrderStatusBadgeStyle,
  fetchCustomerConnections,
  type CustomerOrderItem,
  type CustomerOrderFilters,
  type CustomerConnectionsData,
} from '@/lib/customer-dashboard-client';
import { customerPurchasesQueryCache, createQueryKey } from '@/lib/query-cache';

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'DELIVERED', label: 'Sẵn sàng tải (Đã giao)' },
  { value: 'PROCESSING', label: 'Đang xử lý / Đang cấp' },
  { value: 'PAID', label: 'Đã thanh toán' },
  { value: 'ATTENTION', label: 'Cần hỗ trợ / Đối soát' },
];

export default function PurchasesPage() {
  const initialKey = createQueryKey('customer_purchases', {
    page: 1,
    limit: 10,
  });
  const cachedInitial = customerPurchasesQueryCache.get(initialKey);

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
  const [downloadError, setDownloadError] = useState<{ code: string; message: string } | null>(null);

  const [connections, setConnections] = useState<CustomerConnectionsData | null>(null);
  const purchaseRequestIdRef = React.useRef(0);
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

  const switchChannel = (channel: 'ALL' | 'WEBSITE' | 'TELEGRAM_QR') => {
    setSelectedChannel(channel);
    setPage(1);
    const nextKey = createQueryKey('customer_purchases', {
      page: 1,
      limit,
      channel: channel !== 'ALL' ? channel : undefined,
      status: selectedStatus || undefined,
    });
    const cached = customerPurchasesQueryCache.get(nextKey);
    if (cached) {
      setItems(cached.data);
      setTotal(cached.total ?? cached.data.length);
      setHasNext((cached.total ?? cached.data.length) > limit);
      setIsLoading(false);
    }
  };

  const loadPurchases = useCallback(
    async (targetPage: number, options?: { forceRefresh?: boolean }) => {
      const currentRequestId = ++purchaseRequestIdRef.current;
      const queryKey = createQueryKey('customer_purchases', {
        page: targetPage,
        limit,
        channel: selectedChannel !== 'ALL' ? selectedChannel : undefined,
        status: selectedStatus || undefined,
      });

      const cached = customerPurchasesQueryCache.get(queryKey);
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
      setDownloadError(null);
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

        const res = await fetchCustomerOrders(filters);
        if (currentRequestId !== purchaseRequestIdRef.current) return;

        customerPurchasesQueryCache.set(queryKey, res.items, res.total);
        setItems(res.items);
        setPage(res.page);
        setTotal(res.total);
        setHasNext(res.hasNext);
        setIsLoading(false);
      } catch (err) {
        if (currentRequestId !== purchaseRequestIdRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách sản phẩm đã mua. Vui lòng thử lại.',
        );
        setIsLoading(false);
      } finally {
        if (currentRequestId === purchaseRequestIdRef.current) {
          setIsFetching(false);
        }
      }
    },
    [limit, selectedChannel, selectedStatus],
  );

  useEffect(() => {
    void loadPurchases(page);
  }, [page, loadPurchases]);

  // Client-side quick search filter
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
            : 'Không thể tải xuống gói tài nguyên. Vui lòng kiểm tra lại trạng thái đơn hàng.',
      });
    } finally {
      setDownloadingCode(null);
    }
  };

  const isTelegramLinked = connections?.items.some(
    (c) => (c.provider === 'TELEGRAM_BOT' || c.provider === 'TELEGRAM_OIDC') && c.linked,
  );

  return (
    <AccountShell
      title="Sản phẩm đã mua"
      description="Quản lý toàn bộ tài nguyên số, theo dõi tiến trình bàn giao và tải xuống tệp bản quyền đã cấp phát."
    >
      <div className="space-y-6 font-sans">
        {/* Telegram Integration Notice if not linked */}
        {!isTelegramLinked && (
          <div className="border-l-2 border-[#2AABEE] bg-sky-50/40 pl-4 py-3 pr-3 text-xs text-sky-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Link2 className="h-4 w-4 text-[#2AABEE] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sky-950">Đồng bộ sản phẩm đã mua qua Telegram Bot</p>
                <p className="text-sky-800 text-[11px] mt-0.5 leading-relaxed">
                  Nếu bạn đã từng đặt mua qua Telegram Bot @phohoccodeshop_bot, hãy liên kết tài khoản để toàn bộ đơn hàng và tài nguyên được đồng bộ tại đây.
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

        {/* Flat Toolbar: Channel Filter & Search */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Channel Tabs */}
          <div className="flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none rounded-xl bg-slate-100 p-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => switchChannel('ALL')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                selectedChannel === 'ALL'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Tất cả kênh
            </button>
            <button
              type="button"
              onClick={() => switchChannel('WEBSITE')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                selectedChannel === 'WEBSITE'
                  ? 'bg-white text-emerald-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Website PhoStore
            </button>
            <button
              type="button"
              onClick={() => switchChannel('TELEGRAM_QR')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                selectedChannel === 'TELEGRAM_QR'
                  ? 'bg-white text-[#2AABEE] shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Telegram Bot
            </button>
          </div>

          {/* Status & Search */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative min-w-[180px]">
              <select
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setPage(1);
                }}
                className="w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 py-2 pr-8 text-xs font-medium text-slate-700 shadow-2xs focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                aria-label="Lọc theo trạng thái bàn giao"
              >
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Filter className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            </div>

            <div className="relative min-w-[200px]">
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

        {/* Product Items List - Flat Canvas */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Danh sách tài nguyên bản quyền
                {!isLoading && (
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    ({total} đơn hàng)
                  </span>
                )}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void loadPurchases(page, { forceRefresh: true })}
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
                  className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between px-2"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200" />
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="h-4.5 w-48 rounded bg-slate-200" />
                        <div className="h-5 w-24 rounded-full bg-slate-200" />
                      </div>
                      <div className="h-3.5 w-64 rounded bg-slate-200" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <div className="h-8 w-28 rounded-xl bg-slate-200" />
                    <div className="h-8 w-20 rounded-xl bg-slate-200" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="my-6 flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
              <AlertCircle className="h-8 w-8 text-rose-500" />
              <h4 className="mt-2 text-sm font-bold text-rose-800">Không thể tải dữ liệu</h4>
              <p className="mt-1 text-xs text-rose-600 max-w-md">{error}</p>
              <button
                type="button"
                onClick={() => void loadPurchases(page, { forceRefresh: true })}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="py-16 text-center">
              <Download className="mx-auto h-12 w-12 text-slate-300" />
              <h4 className="mt-3 text-base font-bold text-slate-800">Không tìm thấy sản phẩm</h4>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                {searchQuery || selectedStatus || selectedChannel !== 'ALL'
                  ? 'Không có sản phẩm nào phù hợp với bộ lọc hiện tại. Quý khách có thể thử chọn điều kiện lọc khác.'
                  : 'Bạn chưa có sản phẩm nào được ghi nhận. Mọi đơn hàng thanh toán thành công sẽ hiển thị và cấp quyền tại đây.'}
              </p>
              <div className="mt-5">
                <Link
                  href="/products"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-700 transition"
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
              {displayedItems.map((item) => {
                const channelMeta = getChannelMeta(item.salesChannel);
                const statusMeta = getOrderStatusBadgeStyle(item.state);
                const isDelivered = item.state === 'DELIVERED';
                const isProcessing = item.state === 'PROCESSING' || item.state === 'PAID';
                const isAttention = item.state === 'ATTENTION';
                const isPendingPayment = item.state === 'PENDING_PAYMENT';

                const isDownloadingThis = downloadingCode === item.publicCode;
                const hasErrorThis = downloadError?.code === item.publicCode;

                return (
                  <div
                    key={item.publicCode}
                    className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 hover:bg-slate-50/70 rounded-lg px-2 transition sm:flex-row sm:items-center sm:justify-between"
                  >
                    {/* Item Details */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-50 to-emerald-100/60 text-brand-700 font-bold border border-brand-200/60 shadow-2xs">
                        <Package className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <Link
                            href={`/account/orders/${item.publicCode}`}
                            className="text-sm font-bold text-slate-900 hover:text-brand-600 transition truncate max-w-[280px]"
                          >
                            {item.productTitle}
                          </Link>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                            {item.statusLabel}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono text-slate-700 font-semibold">
                            #{item.publicCode}
                          </span>
                          <span className="text-slate-300">•</span>
                          <span>Số lượng: {item.quantity}</span>
                          <span className="text-slate-300">•</span>
                          <span className="font-semibold text-slate-800 tabular-nums">
                            {formatVnd(item.amountVnd)}
                          </span>
                          <span className="text-slate-300">•</span>
                          <span
                            className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium border ${channelMeta.badgeClass}`}
                          >
                            {channelMeta.label}
                          </span>
                          <span className="text-slate-300">•</span>
                          <span>{formatDateTime(item.createdAt)}</span>
                        </div>

                        {hasErrorThis && (
                          <p className="mt-1.5 text-xs text-rose-600 font-medium">
                            {downloadError.message}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      {isDelivered && (
                        <button
                          type="button"
                          onClick={() => handleDownload(item.publicCode)}
                          disabled={isDownloadingThis}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50 transition active:scale-95"
                          title="Tải gói tài nguyên bản quyền mã hóa an toàn"
                        >
                          {isDownloadingThis ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Đang tải...</span>
                            </>
                          ) : (
                            <>
                              <Download className="h-3.5 w-3.5" />
                              <span>Tải xuống ZIP</span>
                            </>
                          )}
                        </button>
                      )}

                      {isProcessing && (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-medium text-amber-700">
                          <Clock className="h-3.5 w-3.5 animate-pulse text-amber-600" />
                          <span>Đang chuẩn bị hàng</span>
                        </span>
                      )}

                      {isAttention && (
                        <a
                          href={`https://t.me/phohoccode?text=${encodeURIComponent(
                            `Chào PhoStore, tôi cần hỗ trợ kiểm tra đơn hàng #${item.publicCode}`,
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-[#2AABEE] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition"
                        >
                          <Send className="h-3 w-3" />
                          <span>Hỗ trợ</span>
                        </a>
                      )}

                      <Link
                        href={`/account/orders/${item.publicCode}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
                      >
                        <span>{isPendingPayment ? 'Thanh toán' : 'Chi tiết'}</span>
                        <ArrowRight className="h-3 w-3 text-slate-400" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Controls */}
          {total > limit && (
            <div className="flex items-center justify-between border-t border-slate-200/80 pt-4">
              <span className="text-xs text-slate-500">
                Trang <strong className="text-slate-800">{page}</strong> / {Math.ceil(total / limit)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1 || isFetching}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Trang trước</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePageChange(page + 1)}
                  disabled={(!hasNext && page >= totalPages) || isFetching}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  <span>Trang sau</span>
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
