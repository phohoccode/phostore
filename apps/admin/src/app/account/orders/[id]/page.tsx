'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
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
  ChevronRight,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import {
  fetchCustomerOrderDetail,
  fetchCustomerOrderDelivery,
  downloadCustomerOrderArtifact,
  triggerBlobDownload,
  formatVnd,
  formatDateTime,
  getOrderStatusBadgeStyle,
  getChannelMeta,
  type CustomerOrderDetail,
  type CustomerOrderDelivery,
} from '@/lib/customer-dashboard-client';
import { OrderDetailSkeleton } from '@/components/customer-auth/account-skeletons';
import { AccountPaymentCard } from '@/components/customer-auth/account-payment-card';
import { ProductDescription } from '@/components/storefront/product-description';

export default function OrderDetailPage() {
  const params = useParams();
  const rawId = params?.id;
  const orderId = Array.isArray(rawId) ? rawId[0] : rawId || '';

  const [order, setOrder] = useState<CustomerOrderDetail | null>(null);
  const [delivery, setDelivery] = useState<CustomerOrderDelivery | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isDeliveryLoading, setIsDeliveryLoading] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const hasLoadedRef = useRef<boolean>(false);
  const deliveryRef = useRef<CustomerOrderDelivery | null>(null);
  deliveryRef.current = delivery;

  const loadData = useCallback(
    async (options?: { silent?: boolean; isManual?: boolean }) => {
      if (!orderId) return;
      const isSilent = options?.silent ?? false;
      const isManual = options?.isManual ?? false;

      // Skeleton ONLY on initial load before any order data exists
      if (!hasLoadedRef.current && !isSilent && !isManual) {
        setIsLoading(true);
      }
      if (isManual) {
        setIsRefreshing(true);
      }
      if (!isSilent) {
        setError(null);
      }

      try {
        const detail = await fetchCustomerOrderDetail(orderId);
        setOrder(detail);
        hasLoadedRef.current = true;

        // Load delivery availability only for paid or fulfilled orders
        const isPaidOrDelivered =
          detail.state === 'PAID' ||
          detail.state === 'DELIVERED' ||
          detail.fulfillmentState === 'DELIVERED';

        if (isPaidOrDelivered) {
          if (!deliveryRef.current && !isSilent) {
            setIsDeliveryLoading(true);
          }
          try {
            const deliveryData = await fetchCustomerOrderDelivery(detail.publicCode);
            setDelivery(deliveryData);
          } catch {
            setDelivery(null);
          } finally {
            setIsDeliveryLoading(false);
          }
        } else {
          setDelivery(null);
          setIsDeliveryLoading(false);
        }
      } catch (err) {
        // If error occurs during background silent polling, retain current UI
        if (!hasLoadedRef.current || !isSilent) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải chi tiết đơn hàng. Vui lòng thử lại.',
          );
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [orderId],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Polling for pending/processing states every 3 seconds (silent background check without skeleton flicker)
  useEffect(() => {
    const paymentStatus = order?.payment?.status;
    const isPendingPayment =
      paymentStatus &&
      ['PENDING', 'CREATE_PENDING', 'CREATE_UNKNOWN', 'PAYMENT_REVIEW'].includes(paymentStatus);
    const isProcessing =
      order?.state === 'PROCESSING' ||
      order?.purchaseState === 'PURCHASING' ||
      order?.purchaseState === 'QUEUED';

    if (!isPendingPayment && !isProcessing) {
      return;
    }

    const timer = window.setInterval(() => {
      void loadData({ silent: true });
    }, 3000);

    return () => window.clearInterval(timer);
  }, [order?.payment?.status, order?.state, order?.purchaseState, loadData]);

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
      const { filename, blob } = await downloadCustomerOrderArtifact(order.publicCode);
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
        <div className="py-12 text-center font-sans">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-500 mb-3">
            <AlertCircle className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">Không tìm thấy đơn hàng</h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {error || 'Đơn hàng không tồn tại hoặc bạn không có quyền truy cập.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                hasLoadedRef.current = false;
                void loadData();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition"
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

  // Delivery access state per P05
  const deliveryAccess =
    delivery?.access || (order.state === 'DELIVERED' ? 'AVAILABLE' : 'UNAVAILABLE');
  const isAvailable = deliveryAccess === 'AVAILABLE';
  const isProcessing =
    deliveryAccess === 'PROCESSING' ||
    (!delivery && (order.state === 'PROCESSING' || order.state === 'PAID')) ||
    (order.paymentState === 'PAID' &&
      order.purchaseState === 'PURCHASED' &&
      !['DELIVERED', 'DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(order.fulfillmentState));
  // Keep payment reconciliation separate from fulfillment. A verified paid
  // order with a pending delivery must remain an awaiting-delivery state;
  // only an explicit purchase/delivery failure is routed to support review.
  const paymentReview =
    order.paymentState !== 'PAID' &&
    ['PAYMENT_RECONCILING', 'PAYMENT_MISMATCH'].includes(order.paymentState);
  const isSupplierProcessing =
    order.paymentState === 'PAID' && order.purchaseState === 'RECONCILING';
  const purchaseReview =
    order.paymentState === 'PAID' && order.purchaseState === 'PURCHASE_FAILED';
  const deliveryReview =
    order.paymentState === 'PAID' &&
    ['DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(order.fulfillmentState);
  const isReview = paymentReview || isSupplierProcessing || purchaseReview || deliveryReview;
  const reviewTitle = paymentReview
    ? 'Thanh toán đang được đối soát'
    : isSupplierProcessing
      ? 'Nhà cung cấp đang xử lý đơn hàng'
      : purchaseReview
        ? 'Đơn hàng đang cần đối soát nguồn bản quyền'
        : 'Đã thanh toán — cần hỗ trợ giao sản phẩm';
  const reviewDescription = paymentReview
    ? 'Hệ thống đang kiểm tra trạng thái thanh toán với nhà cung cấp thanh toán. Vui lòng không tạo thêm thanh toán.'
    : isSupplierProcessing
      ? 'Đơn hàng đã được ghi nhận. Nhà cung cấp đang xử lý kích hoạt/nâng cấp tài nguyên. Hệ thống sẽ tự động cập nhật ngay khi hoàn tất (thường trong vòng 5-30 phút).'
      : purchaseReview
        ? 'Thanh toán đã được xác nhận nhưng kết quả mua nguồn chưa rõ. Vui lòng liên hệ hỗ trợ; hệ thống không tự mua lại.'
        : 'Thanh toán đã được xác nhận nhưng quá trình giao sản phẩm gặp sự cố. Vui lòng liên hệ hỗ trợ để kiểm tra hoặc thử lại giao hàng.';

  // Support link
  const supportTelegramUrl = `https://t.me/phohoccode?text=${encodeURIComponent(
    `Chào PhoStore, tôi cần hỗ trợ cho đơn hàng #${order.publicCode} (${order.productTitle})`,
  )}`;

  const isPendingOrder = order.state === 'PENDING_PAYMENT';
  const showPaymentDeadline = Boolean(
    isPendingOrder &&
      order.paymentState === 'PENDING_PAYMENT' &&
      !order.canceledAt &&
      order.expiresAt &&
      Date.parse(order.expiresAt) > Date.now(),
  );

  return (
    <AccountShell
      title={`Đơn hàng #${order.publicCode}`}
      description="Xem chi tiết thanh toán, tiến trình xử lý và tài liệu bàn giao sản phẩm."
    >
      <div className="space-y-6 font-sans">
        {/* Open Header Section (Sits directly on canvas, no giant outer card) */}
        <div className="border-b border-slate-200/80 pb-5 space-y-3">
          {/* Breadcrumb Navigation */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-500">
              <Link
                href="/account/orders"
                className="hover:text-slate-800 transition flex items-center gap-1"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Danh sách đơn hàng</span>
              </Link>
              <span className="text-slate-300">/</span>
              <span className="font-mono text-slate-700 font-semibold break-all">
                #{order.publicCode}
              </span>
            </div>

            <Link
              href="/account/orders"
              className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700 hover:underline"
            >
              <span>Xem tất cả đơn hàng</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Main Title Row */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-mono text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                  #{order.publicCode}
                </h1>
                <button
                  type="button"
                  onClick={copyCode}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                  title="Sao chép mã đơn hàng"
                  aria-label="Sao chép mã đơn hàng"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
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
                Khởi tạo ngày:{' '}
                <span className="text-slate-700 font-medium">
                  {formatDateTime(order.createdAt)}
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span
                className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-medium border ${channelMeta.badgeClass}`}
              >
                {channelMeta.label}
              </span>
            </div>
          </div>
        </div>

        {/* Split Layout: Content (Left) + Sticky Payment/QR Action Panel (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* LEFT COLUMN: Flat Content Sections */}
          <div
            className={`divide-y divide-slate-200/80 lg:col-span-7 xl:col-span-8 ${
              isPendingOrder ? 'order-2 lg:order-1' : 'order-1 lg:order-1'
            }`}
          >
            {/* 1. Flat Section: Sản phẩm đặt mua */}
            <div className="pb-8 space-y-4">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Sản phẩm đặt mua
              </span>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 font-bold border border-brand-200/80 shadow-2xs">
                    <Package className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 leading-snug">
                      {order.productTitle}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span>
                        Số lượng: <strong className="text-slate-800">{order.quantity}</strong>
                      </span>
                      <span>•</span>
                      <span>
                        Đơn giá:{' '}
                        <strong className="text-slate-800 tabular-nums">
                          {formatVnd(order.unitPriceVnd)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-left sm:text-right border-t sm:border-t-0 border-slate-100 pt-2 sm:pt-0">
                  <span className="text-xs text-slate-400 block">Thành tiền</span>
                  <span className="text-lg font-bold text-brand-700 tabular-nums">
                    {formatVnd(order.amountVnd)}
                  </span>
                </div>
              </div>
            </div>

            {/* 2. Flat Section: Tiến trình thực hiện đơn hàng (Horizontal 3-Step Milestone) */}
            <div className="py-8 space-y-4">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Tiến trình xử lý đơn hàng
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                {/* Step 1: Payment */}
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      order.paymentState === 'PAID'
                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                        : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    1
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">Thanh toán payOS</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {order.paymentState === 'PAID'
                        ? 'Đã xác nhận an toàn'
                        : 'Chờ khách chuyển khoản'}
                    </p>
                  </div>
                </div>

                {/* Step 2: Source Purchase */}
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      order.purchaseState === 'PURCHASED'
                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                        : order.purchaseState === 'PURCHASING' || order.purchaseState === 'QUEUED'
                          ? 'bg-amber-100 text-amber-700 border border-amber-300 animate-pulse'
                          : order.purchaseState === 'RECONCILING'
                            ? 'bg-purple-100 text-purple-700 border border-purple-300 animate-pulse'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    2
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">Mua nguồn bản quyền</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {order.purchaseState === 'PURCHASED'
                        ? 'Đã hoàn tất nguồn'
                        : order.purchaseState === 'RECONCILING'
                          ? 'Nhà cung cấp đang xử lý'
                          : order.purchaseState === 'PURCHASING'
                            ? 'Đang mua từ đối tác'
                            : 'Theo quy trình tự động'}
                    </p>
                  </div>
                </div>

                {/* Step 3: Fulfillment */}
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      order.fulfillmentState === 'DELIVERED'
                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                        : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    3
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">Bàn giao tài nguyên</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {order.fulfillmentState === 'DELIVERED'
                        ? 'Sẵn sàng tải tệp'
                        : 'Chờ cấp phát bảo mật'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Flat Section: Tài liệu & Bàn giao sản phẩm (P05) */}
            <div className="py-8 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Tài liệu & Bàn giao sản phẩm</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sản phẩm số được hệ thống tự động cấp phát và bàn giao sau khi thanh toán thành
                    công.
                  </p>
                </div>
                {isAvailable && (
                  <span className="inline-flex whitespace-nowrap items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Sẵn sàng tải
                  </span>
                )}
              </div>

              {isDeliveryLoading ? (
                <div className="border-l-2 border-slate-200 pl-4 py-3 space-y-2 animate-pulse">
                  <div className="h-4 w-48 rounded bg-slate-200" />
                  <div className="h-3 w-64 rounded bg-slate-200" />
                </div>
              ) : isAvailable ? (
                /* State: AVAILABLE -> Render Download CTA */
                <div className="border-l-2 border-emerald-500 bg-emerald-50/30 pl-4 py-4 pr-2 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                        <Download className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          Tệp thông tin bàn giao
                        </h4>
                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                          Chứa thông tin tài khoản bản quyền, license key hoặc tệp dữ liệu được mã
                          hóa an toàn kèm tài liệu hướng dẫn.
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
                          <span>Đang tải...</span>
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4" />
                          <span>Tải xuống tệp</span>
                        </>
                      )}
                    </button>
                  </div>

                  {downloadError && (
                    <div className="border-l-2 border-rose-400 bg-rose-50/60 p-2.5 text-xs text-rose-700 font-medium">
                      {downloadError}
                    </div>
                  )}

                  <div className="pt-2 border-t border-emerald-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-emerald-800">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>Dữ liệu được bảo mật bằng tiêu chuẩn mã hóa AES-256-GCM.</span>
                    </span>
                    <Link
                      href="/account/orders"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                    >
                      <span>Xem tất cả đơn hàng</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ) : isProcessing ? (
                /* State: PROCESSING -> Polling/Refresh Guidance */
                <div className="border-l-2 border-amber-400 bg-amber-50/40 pl-4 py-3 pr-2 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
                      <div>
                        <h4 className="text-xs font-bold text-amber-900">
                          Đang chuẩn bị gói tài nguyên bản quyền
                        </h4>
                        <p className="mt-0.5 text-xs text-amber-800 leading-relaxed">
                          Đơn hàng đã thanh toán thành công. Worker đang xử lý mua nguồn và niêm
                          phong gói dữ liệu bản quyền.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void loadData({ isManual: true })}
                      disabled={isRefreshing}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-amber-900 shadow-2xs hover:bg-amber-100/50 transition self-start sm:self-auto disabled:opacity-50"
                    >
                      <RotateCcw className={`h-3 w-3 ${isRefreshing ? 'animate-spin' : ''}`} />
                      <span>{isRefreshing ? 'Đang tải...' : 'Làm mới'}</span>
                    </button>
                  </div>
                </div>
              ) : isReview ? (
                /* State: REVIEW -> Support CTA */
                <div className="border-l-2 border-purple-500 bg-purple-50/40 pl-4 py-3 pr-2 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 text-purple-600 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-xs font-bold text-purple-900">{reviewTitle}</h4>
                        <p className="mt-0.5 text-xs text-purple-800 leading-relaxed">
                          {reviewDescription}
                        </p>
                      </div>
                    </div>

                    <a
                      href={supportTelegramUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#2AABEE] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition self-start sm:self-auto"
                    >
                      <Send className="h-3 w-3" />
                      <span>Hỗ trợ Telegram</span>
                    </a>
                  </div>
                </div>
              ) : (
                /* State: UNAVAILABLE */
                <div className="border-l-2 border-slate-300 pl-4 py-2 text-xs text-slate-500 leading-relaxed">
                  <p>
                    {order.state === 'PENDING_PAYMENT'
                      ? 'Vui lòng hoàn tất thanh toán theo mã QR bên cạnh để hệ thống tự động cấp phát gói bản quyền số.'
                      : order.state === 'CANCELED' || order.state === 'EXPIRED'
                        ? 'Đơn hàng đã hết hạn thanh toán hoặc bị hủy. Không có tài nguyên bàn giao.'
                        : 'Đơn hàng chưa đủ điều kiện tải xuống tài liệu.'}
                  </p>
                </div>
              )}
            </div>

            {/* 4. Flat Section: Product Guides & Warranty */}
            {(order.usageGuide || order.warranty || order.description) && (
              <div className="py-8 space-y-5">
                {order.usageGuide && (
                  <div>
                    <div className="flex items-center gap-2 mb-2 text-slate-900">
                      <FileText className="h-4 w-4 text-brand-600" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Hướng dẫn kích hoạt & sử dụng
                      </h3>
                    </div>
                    <div className="border-l-2 border-brand-500 pl-3.5 py-1 text-xs text-slate-700 leading-relaxed font-sans">
                      <ProductDescription content={order.usageGuide} />
                    </div>
                  </div>
                )}

                {order.warranty && (
                  <div>
                    <div className="flex items-center gap-2 mb-2 text-slate-900">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Chính sách bảo hành
                      </h3>
                    </div>
                    <div className="border-l-2 border-emerald-500 pl-3.5 py-1 text-xs text-slate-700 leading-relaxed font-sans">
                      <ProductDescription content={order.warranty} />
                    </div>
                  </div>
                )}

                {order.description && (
                  <div>
                    <div className="flex items-center gap-2 mb-2 text-slate-900">
                      <Package className="h-4 w-4 text-slate-600" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Mô tả sản phẩm
                      </h3>
                    </div>
                    <div className="border-l-2 border-slate-300 pl-3.5 py-1 text-xs text-slate-600 leading-relaxed font-sans">
                      <ProductDescription content={order.description} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 5. Flat Section: Customer Support Assistance */}
            <div className="pt-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2AABEE]/10 text-[#0088cc]">
                  <HelpCircle className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">Cần hỗ trợ về đơn hàng này?</h4>
                  <p className="text-[11px] text-slate-500">
                    Đội ngũ PhoStore sẵn sàng giải quyết sự cố 24/7 qua Telegram.
                  </p>
                </div>
              </div>

              <a
                href={supportTelegramUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2AABEE] px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition shrink-0 self-start sm:self-auto"
              >
                <Send className="h-3 w-3" />
                <span>Hỗ trợ Telegram</span>
              </a>
            </div>
          </div>

          {/* RIGHT COLUMN: Consolidated Sticky Payment & VietQR Panel */}
          <div
            className={`space-y-4 lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24 lg:border-l lg:border-slate-200/80 lg:pl-8 ${
              isPendingOrder ? 'order-1 lg:order-2' : 'order-2 lg:order-2'
            }`}
          >
            <AccountPaymentCard
              payment={order.payment}
              amountVnd={order.amountVnd}
              publicCode={order.publicCode}
              orderState={order.state}
              onRefresh={() => void loadData({ isManual: true })}
              refreshing={isRefreshing}
            />

            {/* Timing / Expiry alert if applicable */}
            {(showPaymentDeadline || order.canceledAt) && (
              <div className="border-l-2 border-amber-400 bg-amber-50/40 pl-3 py-2 text-xs">
                {showPaymentDeadline && order.expiresAt && (
                  <div className="flex items-center gap-2 text-amber-800">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      Hạn thanh toán: <strong>{formatDateTime(order.expiresAt)}</strong>
                    </span>
                  </div>
                )}
                {order.canceledAt && (
                  <div className="flex items-center gap-2 text-rose-800">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                    <span>
                      Đơn hàng đã hủy lúc <strong>{formatDateTime(order.canceledAt)}</strong>.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </AccountShell>
  );
}
