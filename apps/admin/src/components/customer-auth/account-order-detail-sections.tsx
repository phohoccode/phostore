'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Loader2,
  Package,
  RotateCcw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { CategoryBadge, StatusBadge } from '@/components/Badge';
import { ProductDescription } from '@/components/storefront/product-description';
import {
  formatDateTime,
  formatVnd,
  getChannelMeta,
  type CustomerOrderDetail,
} from '@/lib/customer-dashboard-client';
import type { OrderDeliveryViewState } from '@/lib/use-customer-order-detail';

export function OrderDetailErrorState({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="py-12 text-center font-sans">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-none bg-rose-50 text-rose-500 mb-3">
        <AlertCircle className="h-8 w-8" />
      </div>
      <h3 className="text-lg font-bold text-slate-900">Không tìm thấy đơn hàng</h3>
      <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
        {error || 'Đơn hàng không tồn tại hoặc bạn không có quyền truy cập.'}
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="control inline-flex items-center gap-1.5 bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 transition"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Thử lại</span>
        </button>
        <Link
          href="/account/orders"
          className="control inline-flex items-center gap-1.5 border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Về danh sách đơn hàng</span>
        </Link>
      </div>
    </div>
  );
}

export function OrderDetailHeader({
  order,
  copied,
  onCopyCode,
}: {
  order: CustomerOrderDetail;
  copied: boolean;
  onCopyCode: () => void;
}) {
  const channelMeta = getChannelMeta(order.salesChannel);
  return (
    <div className="border-b border-slate-200/80 pb-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-500">
          <Link href="/account/orders" className="hover:text-slate-800 transition flex items-center gap-1">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Danh sách đơn hàng</span>
          </Link>
          <span className="text-slate-300">/</span>
          <span className="font-mono text-slate-700 font-semibold break-all">
            #{order.publicCode}
          </span>
        </div>
      </div>

      <div className="flex flex-row sm:items-center justify-between gap-3 pt-1">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              #{order.publicCode}
            </h1>
            <button
              type="button"
              onClick={onCopyCode}
              className="control-icon-compact text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition justify-center"
              title="Sao chép mã đơn hàng"
              aria-label="Sao chép mã đơn hàng"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Tạo lúc:{' '}
            <span className="text-slate-700 font-medium">{formatDateTime(order.createdAt)}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <CategoryBadge label={channelMeta.label} />
        </div>
      </div>
    </div>
  );
}

export function OrderPurchasedProductSection({ order }: { order: CustomerOrderDetail }) {
  return (
    <div className="pb-8 space-y-4">
      <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
        Sản phẩm đặt mua
      </span>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-none bg-brand-50 text-brand-600 font-bold border border-brand-200/80">
            <Package className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 leading-snug">{order.productTitle}</h3>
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
  );
}

export function OrderProgressSteps({ order }: { order: CustomerOrderDetail }) {
  return (
    <div className="py-8 space-y-4">
      <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
        Tiến trình xử lý đơn hàng
      </span>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-none text-xs font-bold ${
              order.paymentState === 'PAID'
                ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            1
          </div>
          <div>
            <p className="font-semibold text-slate-900">Thanh toán đơn hàng</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {order.paymentState === 'PAID' ? 'Đã xác nhận an toàn' : 'Chờ thanh toán'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-none text-xs font-bold ${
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
            <p className="font-semibold text-slate-900">Chuẩn bị sản phẩm</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {order.purchaseState === 'PURCHASED'
                ? 'Đã chuẩn bị xong'
                : order.purchaseState === 'RECONCILING'
                  ? 'Đang xử lý đơn hàng'
                  : order.purchaseState === 'PURCHASING'
                    ? 'Đang chuẩn bị sản phẩm'
                    : 'Theo quy trình tự động'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-none text-xs font-bold ${
              order.fulfillmentState === 'DELIVERED'
                ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            3
          </div>
          <div>
            <p className="font-semibold text-slate-900">Giao sản phẩm</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {order.fulfillmentState === 'DELIVERED' ? 'Sẵn sàng tải tệp' : 'Đang chuẩn bị giao'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OrderDeliverySection({
  orderState,
  viewState,
  isDeliveryLoading,
  isDownloading,
  downloadError,
  isRefreshing,
  onDownload,
  onRefresh,
}: {
  orderState: string;
  viewState: OrderDeliveryViewState;
  isDeliveryLoading: boolean;
  isDownloading: boolean;
  downloadError: string | null;
  isRefreshing: boolean;
  onDownload: () => void;
  onRefresh: () => void;
}) {
  return (
    <div className="py-8 space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Sản phẩm & Tải về</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Sản phẩm số sẵn sàng tải xuống ngay sau khi đơn hàng hoàn tất.
          </p>
        </div>
        {viewState.isAvailable && (
          <StatusBadge tone="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
            Sẵn sàng tải
          </StatusBadge>
        )}
      </div>

      {isDeliveryLoading ? (
        <div className="border-l-2 border-slate-200 pl-4 py-3 space-y-2 animate-pulse">
          <div className="h-4 w-48 rounded-none bg-slate-200" />
          <div className="h-3 w-64 rounded-none bg-slate-200" />
        </div>
      ) : viewState.isAvailable ? (
        <div className="border-l-2 border-emerald-500 bg-emerald-50/30 pl-4 py-4 pr-2 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-none bg-emerald-600 text-white">
                <Download className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">Tệp dữ liệu sản phẩm</h4>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Chứa thông tin tài khoản bản quyền, license key hoặc tệp dữ liệu được mã hóa an
                  toàn kèm tài liệu hướng dẫn.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onDownload}
              disabled={isDownloading}
              className="control inline-flex shrink-0 items-center justify-center gap-2 bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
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
            <p role="alert" className="text-xs text-rose-700 font-medium pt-1">
              {downloadError}
            </p>
          )}

          <div className="pt-2 border-t border-emerald-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-emerald-800">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Thông tin sản phẩm của bạn được bảo mật an toàn.</span>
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
      ) : viewState.isProcessing ? (
        <div className="border-l-2 border-amber-400 bg-amber-50/40 pl-4 py-3 pr-2 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
              <div>
                <h4 className="text-xs font-bold text-amber-900">
                  Đang chuẩn bị gói tài nguyên bản quyền
                </h4>
                <p className="mt-0.5 text-xs text-amber-800 leading-relaxed">
                  Đơn hàng đã thanh toán thành công. Hệ thống đang chuẩn bị sản phẩm cho bạn, vui
                  lòng đợi trong giây lát.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="control inline-flex shrink-0 items-center justify-center gap-1.5 border border-amber-300 bg-white px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100/50 transition self-start sm:self-auto disabled:opacity-50"
            >
              <RotateCcw className={`h-3 w-3 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Đang tải...' : 'Làm mới'}</span>
            </button>
          </div>
        </div>
      ) : viewState.isReview ? (
        <div className="border-l-2 border-purple-500 bg-purple-50/40 pl-4 py-3 pr-2 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-purple-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold text-purple-900">{viewState.reviewTitle}</h4>
                <p className="mt-0.5 text-xs text-purple-800 leading-relaxed">
                  {viewState.reviewDescription}
                </p>
              </div>
            </div>

            <a
              href={viewState.supportTelegramUrl}
              target="_blank"
              rel="noreferrer"
              className="control inline-flex shrink-0 items-center justify-center gap-1.5 bg-[#2AABEE] px-3.5 text-xs font-semibold text-white hover:bg-[#229ED9] transition self-start sm:self-auto"
            >
              <Send className="h-3 w-3" />
              <span>Hỗ trợ Telegram</span>
            </a>
          </div>
        </div>
      ) : (
        <div className="border-l-2 border-slate-300 pl-4 py-2 text-xs text-slate-500 leading-relaxed">
          <p>
            {orderState === 'PENDING_PAYMENT'
              ? 'Vui lòng hoàn tất thanh toán theo mã QR bên cạnh để hệ thống tự động cấp phát gói bản quyền số.'
              : orderState === 'CANCELED' || orderState === 'EXPIRED'
                ? 'Đơn hàng đã hết hạn thanh toán hoặc bị hủy. Không có tài nguyên bàn giao.'
                : 'Sản phẩm chỉ có thể tải về sau khi đơn hàng được thanh toán và giao thành công.'}
          </p>
        </div>
      )}
    </div>
  );
}

export function OrderGuidesSection({ order }: { order: CustomerOrderDetail }) {
  if (!order.usageGuide && !order.warranty && !order.description) return null;
  return (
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
  );
}
