'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  Download,
  Package,
  ShoppingBag,
  ExternalLink,
  RotateCcw,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Calendar,
  Layers,
  Loader2,
} from 'lucide-react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import {
  fetchCustomerOrders,
  downloadCustomerOrderZip,
  triggerBlobDownload,
  formatVnd,
  formatDateTime,
  getChannelMeta,
  type CustomerOrderItem,
} from '@/lib/customer-dashboard-client';

export default function PurchasesPage() {
  const [items, setItems] = useState<CustomerOrderItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<{ code: string; message: string } | null>(
    null,
  );

  const loadPurchases = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Fetch delivered orders
      const res = await fetchCustomerOrders({
        status: 'DELIVERED',
        page: 1,
        limit: 50,
      });
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách sản phẩm đã mua. Vui lòng thử lại.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPurchases();
  }, [loadPurchases]);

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
        message: err instanceof Error ? err.message : 'Tải xuống gói dữ liệu thất bại.',
      });
    } finally {
      setDownloadingCode(null);
    }
  };

  return (
    <AccountShell
      title="Sản phẩm đã mua"
      description="Quản lý và tải lại toàn bộ tài nguyên, thông tin bản quyền đã được bàn giao thành công."
    >
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Danh mục tài nguyên bản quyền</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Chỉ các đơn hàng ở trạng thái Đã giao hàng mới có quyền truy cập gói dữ liệu bàn giao.
              </p>
            </div>
            <button
              type="button"
              onClick={loadPurchases}
              disabled={isLoading}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-50 transition"
            >
              <RotateCcw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>

          {isLoading ? (
            <div className="divide-y divide-slate-100 animate-pulse">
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
            <div className="my-6 flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 p-6 text-center">
              <AlertCircle className="h-8 w-8 text-red-500" />
              <h4 className="mt-2 text-sm font-bold text-red-800">Không thể tải dữ liệu</h4>
              <p className="mt-1 text-xs text-red-600 max-w-md">{error}</p>
              <button
                type="button"
                onClick={loadPurchases}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-red-700 transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center">
              <Download className="mx-auto h-12 w-12 text-slate-300" />
              <h4 className="mt-3 text-base font-bold text-slate-800">Chưa có sản phẩm nào</h4>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Bạn chưa có đơn hàng nào hoàn tất giao hàng. Khi mua hàng và được bàn giao thành công, tài nguyên sẽ xuất hiện tại đây.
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
            <div className="divide-y divide-slate-100">
              {items.map((item) => {
                const channelMeta = getChannelMeta(item.salesChannel);
                const isDownloadingThis = downloadingCode === item.publicCode;
                const hasErrorThis = downloadError?.code === item.publicCode;

                return (
                  <div
                    key={item.publicCode}
                    className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 hover:bg-slate-50/60 rounded-xl px-2 transition sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 font-bold border border-emerald-200">
                        <Package className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/account/orders/${item.publicCode}`}
                            className="text-sm font-bold text-slate-900 hover:text-brand-600 transition"
                          >
                            {item.productTitle}
                          </Link>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="h-3 w-3" />
                            Đã giao hàng
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono text-slate-700">#{item.publicCode}</span>
                          <span className="text-slate-300">•</span>
                          <span>Số lượng: {item.quantity}</span>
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
                          <p className="mt-1.5 text-xs text-rose-600">{downloadError.message}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => handleDownload(item.publicCode)}
                        disabled={isDownloadingThis}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50 transition active:scale-95"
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

                      <Link
                        href={`/account/orders/${item.publicCode}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
                      >
                        <span>Chi tiết</span>
                        <ArrowRight className="h-3 w-3 text-slate-400" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AccountShell>
  );
}
