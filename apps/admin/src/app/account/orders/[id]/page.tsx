'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ShoppingBag,
  Download,
  CheckCircle2,
  AlertCircle,
  Clock,
  Package,
  ShieldCheck,
  HelpCircle,
  Copy,
  Check,
  Send,
  Loader2,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import {
  fetchCustomerOrderDetail,
  fetchCustomerOrderDelivery,
  downloadCustomerOrderZip,
  triggerBlobDownload,
  formatVnd,
  formatDateTime,
  getOrderStatusBadgeStyle,
  getChannelMeta,
  type CustomerOrderDetail,
  type CustomerOrderDelivery,
} from '@/lib/customer-dashboard-client';
import { OrderDetailSkeleton } from '@/components/customer-auth/account-skeletons';

export default function OrderDetailPage() {
  const params = useParams();
  const rawId = params?.id;
  const orderId = Array.isArray(rawId) ? rawId[0] : rawId || '';

  const [order, setOrder] = useState<CustomerOrderDetail | null>(null);
  const [delivery, setDelivery] = useState<CustomerOrderDelivery | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isDeliveryLoading, setIsDeliveryLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!orderId) return;
    setIsLoading(true);
    setError(null);
    try {
      const detail = await fetchCustomerOrderDetail(orderId);
      setOrder(detail);
      setIsLoading(false);

      // Load delivery availability
      setIsDeliveryLoading(true);
      try {
        const deliveryData = await fetchCustomerOrderDelivery(detail.publicCode);
        setDelivery(deliveryData);
      } catch {
        // Delivery info might be unavailable for canceled/unpaid orders
        setDelivery(null);
      } finally {
        setIsDeliveryLoading(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tải chi tiết đơn hàng. Vui lòng thử lại.',
      );
      setIsLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const copyCode = () => {
    if (!order?.publicCode) return;
    navigator.clipboard.writeText(order.publicCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = async () => {
    if (!order?.publicCode || isDownloading) return;
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const { filename, blob } = await downloadCustomerOrderZip(order.publicCode);
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Tải xuống gói dữ liệu thất bại. Vui lòng thử lại.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  if (isLoading) {
    return (
      <AccountShell
        title="Chi tiết đơn hàng"
        description="Đang tải dữ liệu đơn hàng và trạng thái bàn giao tài nguyên..."
      >
        <OrderDetailSkeleton />
      </AccountShell>
    );
  }

  if (error || !order) {
    return (
      <AccountShell title="Chi tiết đơn hàng">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-red-500" />
          <h3 className="mt-3 text-base font-bold text-red-800">Không tìm thấy đơn hàng</h3>
          <p className="mt-1 text-xs text-red-600 max-w-md mx-auto">
            {error || 'Đơn hàng không tồn tại hoặc bạn không có quyền truy cập.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-red-700 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </button>
            <Link
              href="/account/orders"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Về danh sách đơn hàng</span>
            </Link>
          </div>
        </div>
      </AccountShell>
    );
  }

  const statusMeta = getOrderStatusBadgeStyle(order.state);
  const channelMeta = getChannelMeta(order.salesChannel);
  const isZipEligible = delivery?.access === 'AVAILABLE';

  return (
    <AccountShell
      title={`Đơn hàng #${order.publicCode}`}
      description="Xem chi tiết thanh toán, tiến trình xử lý và tài liệu bàn giao sản phẩm."
    >
      <div className="space-y-6">
        {/* Navigation Breadcrumb & Back */}
        <div className="flex items-center justify-between">
          <Link
            href="/account/orders"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại danh sách đơn hàng</span>
          </Link>
        </div>

        {/* 1. Primary Order Header Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-base font-bold text-slate-900">
                  #{order.publicCode}
                </span>
                <button
                  type="button"
                  onClick={copyCode}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                  title="Sao chép mã đơn hàng"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                  {order.statusLabel}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Khởi tạo ngày: <span className="text-slate-700">{formatDateTime(order.createdAt)}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-medium border ${channelMeta.badgeClass}`}
              >
                {channelMeta.label}
              </span>
            </div>
          </div>

          {/* Pricing & Item Info */}
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Sản phẩm đặt mua
              </h4>
              <div className="mt-3 flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 font-bold border border-brand-200">
                  <Package className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{order.productTitle}</h3>
                  <div className="mt-1 text-xs text-slate-500">
                    <span>Số lượng: <strong className="text-slate-700">{order.quantity}</strong></span>
                    <span className="mx-2 text-slate-300">•</span>
                    <span>Đơn giá: <strong className="text-slate-700 tabular-nums">{formatVnd(order.unitPriceVnd)}</strong></span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50/80 p-4 border border-slate-100 flex flex-col justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Tổng thanh toán
              </span>
              <div className="mt-2">
                <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {formatVnd(order.amountVnd)}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Đã bao gồm toàn bộ thuế, phí dịch vụ và bảo hành.
                </p>
              </div>
            </div>
          </div>

          {/* Timing & Cancellation Details if applicable */}
          {(order.expiresAt || order.canceledAt) && (
            <div className="mt-6 rounded-xl bg-amber-50/60 p-4 border border-amber-200/60 text-xs">
              {order.expiresAt && order.state === 'PENDING_PAYMENT' && (
                <div className="flex items-center gap-2 text-amber-800">
                  <Clock className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    Thời hạn thanh toán đơn hàng:{' '}
                    <strong>{formatDateTime(order.expiresAt)}</strong>
                  </span>
                </div>
              )}
              {order.canceledAt && (
                <div className="flex items-center gap-2 text-rose-800">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    Đơn hàng đã hủy vào lúc <strong>{formatDateTime(order.canceledAt)}</strong>.
                    {order.cancellationReason && ` Lý do: ${order.cancellationReason}`}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Delivery & Entitlement Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Tài liệu & Bàn giao sản phẩm</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Quyền truy cập và gói dữ liệu mã hóa bản quyền được cấp phát tự động.
              </p>
            </div>
            {isZipEligible && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Sẵn sàng tải xuống
              </span>
            )}
          </div>

          <div className="mt-6">
            {isDeliveryLoading ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 animate-pulse">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200" />
                    <div className="space-y-2">
                      <div className="h-4 w-56 rounded bg-slate-200" />
                      <div className="h-3 w-72 rounded bg-slate-200" />
                    </div>
                  </div>
                  <div className="h-10 w-36 rounded-xl bg-slate-200" />
                </div>
              </div>
            ) : isZipEligible ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                      <Download className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Gói thông tin bàn giao đơn hàng (.ZIP)
                      </h4>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Bao gồm thông tin đăng nhập, tài nguyên bản quyền và hướng dẫn bảo quản.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={isDownloading}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition active:scale-95"
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Đang tải xuống...</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4" />
                        <span>Tải xuống gói .ZIP</span>
                      </>
                    )}
                  </button>
                </div>

                {downloadError && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                    {downloadError}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="flex items-start gap-3">
                  <Clock className="h-5 w-5 text-slate-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-slate-800">
                      Tài nguyên bàn giao chưa sẵn sàng
                    </h4>
                    <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                      {order.state === 'PENDING_PAYMENT'
                        ? 'Vui lòng hoàn tất thanh toán cho đơn hàng để hệ thống tự động khởi tạo và phát hành tài nguyên.'
                        : order.state === 'PROCESSING' || order.state === 'PAID'
                        ? 'Đơn hàng đang trong quá trình chuẩn bị tài nguyên. Khi hoàn tất, nút tải xuống sẽ tự động kích hoạt.'
                        : order.state === 'DELIVERED'
                        ? 'Đơn hàng đã được đánh dấu bàn giao qua Telegram hoặc email trực tiếp.'
                        : 'Đơn hàng chưa đủ điều kiện tải xuống tài liệu.'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Product Guides & Warranty (if provided in metadata) */}
        {(order.usageGuide || order.warranty || order.description) && (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-6">
            {order.usageGuide && (
              <div>
                <div className="flex items-center gap-2 mb-2 text-slate-900">
                  <FileText className="h-4 w-4 text-brand-600" />
                  <h3 className="text-sm font-bold">Hướng dẫn kích hoạt & sử dụng</h3>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed font-sans border border-slate-100">
                  {order.usageGuide}
                </div>
              </div>
            )}

            {order.warranty && (
              <div>
                <div className="flex items-center gap-2 mb-2 text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <h3 className="text-sm font-bold">Chính sách bảo hành</h3>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed font-sans border border-slate-100">
                  {order.warranty}
                </div>
              </div>
            )}

            {order.description && (
              <div>
                <div className="flex items-center gap-2 mb-2 text-slate-900">
                  <Package className="h-4 w-4 text-slate-600" />
                  <h3 className="text-sm font-bold">Mô tả sản phẩm</h3>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600 leading-relaxed font-sans border border-slate-100">
                  {order.description}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4. Customer Support Assistance Box */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2AABEE]/10 text-[#0088cc]">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Cần hỗ trợ về đơn hàng này?</h4>
              <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                Đội ngũ PhoStore sẵn sàng hỗ trợ kích hoạt và giải quyết sự cố 24/7 qua Telegram.
              </p>
            </div>
          </div>

          <a
            href={`https://t.me/phohoccode?text=${encodeURIComponent(`Chào PhoStore, tôi cần hỗ trợ cho đơn hàng #${order.publicCode}`)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2AABEE] px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#229ED9] transition shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Liên hệ hỗ trợ Telegram</span>
          </a>
        </div>
      </div>
    </AccountShell>
  );
}
