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
  ExternalLink,
  ChevronRight,
  Layers,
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
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center font-sans">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h3 className="mt-3 text-base font-bold text-rose-800">Không tìm thấy đơn hàng</h3>
          <p className="mt-1 text-xs text-rose-600 max-w-md mx-auto">
            {error || 'Đơn hàng không tồn tại hoặc bạn không có quyền truy cập.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 transition"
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

  // Determine delivery access state per P05 contract
  const deliveryAccess = delivery?.access || (order.state === 'DELIVERED' ? 'AVAILABLE' : 'UNAVAILABLE');
  const isAvailable = deliveryAccess === 'AVAILABLE';
  const isProcessing = deliveryAccess === 'PROCESSING' || (!delivery && (order.state === 'PROCESSING' || order.state === 'PAID'));
  const isReview = deliveryAccess === 'REVIEW' || order.state === 'ATTENTION';

  // Support link
  const supportTelegramUrl = `https://t.me/phohoccode?text=${encodeURIComponent(
    `Chào PhoStore, tôi cần hỗ trợ cho đơn hàng #${order.publicCode} (${order.productTitle})`,
  )}`;

  return (
    <AccountShell
      title={`Đơn hàng #${order.publicCode}`}
      description="Xem chi tiết thanh toán, tiến trình xử lý và tài liệu bàn giao sản phẩm."
    >
      <div className="space-y-6 font-sans">
        {/* Navigation Breadcrumb */}
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-500">
            <Link href="/account/orders" className="hover:text-slate-800 transition flex items-center gap-1">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Danh sách đơn hàng</span>
            </Link>
            <span className="text-slate-300">/</span>
            <span className="font-mono text-slate-700 font-semibold">#{order.publicCode}</span>
          </div>

          <Link
            href="/account/purchases"
            className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700 hover:underline"
          >
            <span>Đến Sản phẩm đã mua</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* 1. Primary Order Header Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-lg font-bold text-slate-900">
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
                Khởi tạo ngày: <span className="text-slate-700 font-medium">{formatDateTime(order.createdAt)}</span>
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
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Sản phẩm đặt mua
              </h4>
              <div className="mt-3 flex items-start gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 font-bold border border-brand-200">
                  <Package className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{order.productTitle}</h3>
                  <div className="mt-1 text-xs text-slate-500">
                    <span>Số lượng: <strong className="text-slate-800">{order.quantity}</strong></span>
                    <span className="mx-2 text-slate-300">•</span>
                    <span>Đơn giá: <strong className="text-slate-800 tabular-nums">{formatVnd(order.unitPriceVnd)}</strong></span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50/80 p-4 border border-slate-100 flex flex-col justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Tổng thanh toán
              </span>
              <div className="mt-2">
                <p className="text-2xl font-bold tracking-tight text-brand-700 tabular-nums">
                  {formatVnd(order.amountVnd)}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Đã bao gồm toàn bộ thuế, phí dịch vụ và bảo hành chính hãng.
                </p>
              </div>
            </div>
          </div>

          {/* Pipeline Milestones: Payment -> Purchase -> Delivery */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
              Tiến trình thực hiện đơn hàng
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="flex items-center gap-2">
                <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  order.paymentState === 'PAID' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                }`}>
                  1
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Thanh toán payOS</p>
                  <p className="text-[11px] text-slate-500">{order.paymentState === 'PAID' ? 'Đã xác nhận' : 'Chờ xử lý'}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  order.purchaseState === 'PURCHASED' ? 'bg-emerald-100 text-emerald-700' : order.purchaseState === 'PURCHASING' || order.purchaseState === 'QUEUED' ? 'bg-amber-100 text-amber-700 animate-pulse' : 'bg-slate-200 text-slate-600'
                }`}>
                  2
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Mua nguồn bản quyền</p>
                  <p className="text-[11px] text-slate-500">{order.purchaseState === 'PURCHASED' ? 'Đã hoàn tất' : order.purchaseState === 'PURCHASING' ? 'Đang thực hiện' : 'Theo thứ tự'}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  order.fulfillmentState === 'DELIVERED' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                }`}>
                  3
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Bàn giao tài nguyên</p>
                  <p className="text-[11px] text-slate-500">{order.fulfillmentState === 'DELIVERED' ? 'Sẵn sàng tải ZIP' : 'Chờ cấp phát'}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Timing & Cancellation Details if applicable */}
          {(order.expiresAt || order.canceledAt) && (
            <div className="rounded-xl bg-amber-50/60 p-4 border border-amber-200/60 text-xs">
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

        {/* 2. Delivery & Entitlement Card (P05 Website Fulfillment) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Tài liệu & Bàn giao sản phẩm</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Quyền truy cập và gói tài nguyên mã hóa bản quyền được cấp phát tự động theo hợp đồng P05.
              </p>
            </div>
            {isAvailable && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Sẵn sàng tải xuống
              </span>
            )}
          </div>

          <div>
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
            ) : isAvailable ? (
              /* State: AVAILABLE -> Render Download CTA */
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                      <Download className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Gói thông tin bàn giao bản quyền (.ZIP)
                      </h4>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        Chứa thông tin tài khoản bản quyền, license key hoặc tệp dữ liệu được mã hóa an toàn kèm tài liệu hướng dẫn.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={isDownloading}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition active:scale-95"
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
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700 font-medium">
                    {downloadError}
                  </div>
                )}

                <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between text-xs text-emerald-800">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <span>Dữ liệu được bảo mật bằng tiêu chuẩn mã hóa AES-256-GCM.</span>
                  </span>
                  <Link
                    href="/account/purchases"
                    className="font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                  >
                    Xem trong mục Sản phẩm đã mua →
                  </Link>
                </div>
              </div>
            ) : isProcessing ? (
              /* State: PROCESSING -> Polling/Refresh Guidance */
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Clock className="h-5 w-5 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
                    <div>
                      <h4 className="text-sm font-bold text-amber-900">
                        Đang chuẩn bị gói tài nguyên bản quyền
                      </h4>
                      <p className="mt-1 text-xs text-amber-800 leading-relaxed">
                        Đơn hàng đã thanh toán thành công. Worker đang xử lý mua nguồn và niêm phong gói dữ liệu bản quyền. Quá trình thường diễn ra trong 30 giây đến 3 phút.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void loadData()}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-900 shadow-2xs hover:bg-amber-100/50 transition"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Làm mới tiến trình</span>
                  </button>
                </div>
              </div>
            ) : isReview ? (
              /* State: REVIEW -> Support CTA */
              <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-purple-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-purple-900">
                        Đơn hàng đang trong quy trình rà soát đối soát
                      </h4>
                      <p className="mt-1 text-xs text-purple-800 leading-relaxed">
                        Hệ thống đang tiến hành đối soát thông tin với nhà cung cấp để bảo đảm bản quyền chính xác nhất. Vui lòng liên hệ hỗ trợ để được ưu tiên xử lý.
                      </p>
                    </div>
                  </div>

                  <a
                    href={supportTelegramUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Hỗ trợ qua Telegram</span>
                  </a>
                </div>
              </div>
            ) : (
              /* State: UNAVAILABLE -> Helpful explanation */
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="flex items-start gap-3">
                  <Clock className="h-5 w-5 text-slate-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-slate-800">
                      Tài nguyên bàn giao chưa sẵn sàng
                    </h4>
                    <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                      {order.state === 'PENDING_PAYMENT'
                        ? 'Vui lòng hoàn tất thanh toán để hệ thống tự động khởi tạo gói bản quyền số.'
                        : order.state === 'CANCELED' || order.state === 'EXPIRED'
                        ? 'Đơn hàng đã hết hạn thanh toán hoặc bị hủy. Không có tài nguyên bàn giao.'
                        : order.salesChannel === 'TELEGRAM_QR'
                        ? 'Đơn hàng từ kênh Telegram Bot. Nếu chưa liên kết, vui lòng kết nối tài khoản tại mục Kết nối để đồng bộ dữ liệu.'
                        : 'Đơn hàng chưa đủ điều kiện tải xuống tài liệu.'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Product Guides & Warranty */}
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
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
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
            href={supportTelegramUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2AABEE] px-4 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Liên hệ hỗ trợ Telegram</span>
          </a>
        </div>
      </div>
    </AccountShell>
  );
}
