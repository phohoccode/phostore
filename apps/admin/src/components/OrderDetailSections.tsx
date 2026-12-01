'use client';

import React, { type RefObject } from 'react';
import Link from 'next/link';
import {
  User,
  ShoppingBag,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  ShieldAlert,
  QrCode,
  Truck,
  RefreshCw,
  Check,
} from 'lucide-react';
import type { AdminOrder, AdminProduct, PurchaseUiState, DeliveryUiState } from '@/types/dashboard-view';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatOrderPaymentStateLabel,
} from '@/lib/formatters';
import { domainReasonLabel } from '@/lib/admin-display';
import { getPaidUndeliveredReason } from '@/lib/order-view';
import {
  PurchaseStatusBadge,
  DeliveryStatusBadge,
  SupplierStockBadge,
  ChannelBadge,
} from './StatusBadge';

export function OrderDetailAlertBanner({ order }: { order: AdminOrder }) {
  const paidUndelivered = getPaidUndeliveredReason(order);
  const isReconciling = order.status === 'RECONCILING';

  if (paidUndelivered) {
    return (
      <div
        className={`rounded-none p-4 border-l-2 space-y-2 ${
          paidUndelivered.badgeClass.includes('rose')
            ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-500'
            : paidUndelivered.badgeClass.includes('amber')
              ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-500'
              : 'bg-blue-50/90 dark:bg-blue-950/40 border-blue-500'
        }`}
      >
        <div className="flex items-center gap-2 font-bold text-xs">
          <ShieldAlert
            className={`w-4 h-4 shrink-0 ${
              paidUndelivered.badgeClass.includes('rose')
                ? 'text-rose-600 dark:text-rose-400'
                : paidUndelivered.badgeClass.includes('amber')
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-blue-600 dark:text-blue-400'
            }`}
          />
          <span className="text-slate-900 dark:text-slate-100">{paidUndelivered.label}</span>
        </div>
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          {paidUndelivered.subtext}
        </p>
        {order.errorReason && (
          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70">
            Lý do: {domainReasonLabel(order.errorReason)}
          </p>
        )}
      </div>
    );
  }

  if (isReconciling) {
    return (
      <div className="rounded-none p-4 bg-amber-50/80 dark:bg-amber-950/40 border-l-2 border-amber-500 space-y-2">
        <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-sm">
          <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>Đơn hàng cần đối soát</span>
        </div>
        <p className="text-xs text-amber-800/90 dark:text-amber-300 leading-relaxed">
          Kiểm tra kết quả mua trước khi thao tác tiếp để tránh phát sinh giao dịch trùng.
        </p>
      </div>
    );
  }

  if (order.status === 'DELIVERY_FAILED') {
    return (
      <div className="rounded-none p-4 bg-rose-50/90 dark:bg-rose-950/40 border-l-2 border-rose-500 space-y-2">
        <div className="flex items-center gap-2 text-rose-950 dark:text-rose-200 font-bold text-sm">
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>Chưa gửi được hàng cho khách</span>
        </div>
        <p className="text-xs text-rose-900 dark:text-rose-300 leading-relaxed">
          Kiểm tra kết quả gửi và khả năng nhận tin của khách.
        </p>
      </div>
    );
  }

  return null;
}

export function OrderDetailSummarySection({
  order,
  paymentsHref,
  copiedId,
  onCopyOrderId,
  onClose,
}: {
  order: AdminOrder;
  paymentsHref: string;
  copiedId: boolean;
  onCopyOrderId: () => void;
  onClose: () => void;
}) {
  return (
    <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
        <ShoppingBag className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        Thông tin sản phẩm & thanh toán
      </h4>
      <div className="space-y-2 text-xs">
        <div className="flex flex-wrap justify-between items-start gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <div className="font-medium text-slate-800 dark:text-slate-200 break-words">
              {order.productTitle}
            </div>
            <div className="text-slate-400 dark:text-slate-500 text-[11px]">
              Số lượng: {order.quantity}
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="font-bold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
              {formatCurrencyVnd(order.amountVnd, 'Chưa xác định')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-[11px]">
          <div>
            <span className="text-slate-400 dark:text-slate-500">Kênh bán hàng:</span>
            <div className="mt-1">
              <ChannelBadge channel={order.channel} />
            </div>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500">Phương thức thanh toán:</span>
            <p className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1 mt-0.5">
              <QrCode className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
              {order.paymentChannel || '—'}
            </p>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500">Trạng thái thanh toán:</span>
            <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
              {formatOrderPaymentStateLabel(order.paymentStatus)}
            </p>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500">
              Thời gian xác nhận thanh toán:
            </span>
            <p
              className={`font-medium mt-0.5 ${order.paidAt ? 'text-slate-800 dark:text-slate-200 font-semibold' : 'text-slate-500 dark:text-slate-400 italic'}`}
            >
              {order.paidAt
                ? formatDateTimeVi(order.paidAt)
                : order.paymentStatus === 'PAID'
                  ? 'Chờ xác nhận thanh toán'
                  : 'Chưa có xác nhận thanh toán'}
            </p>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500">
              Mã giao dịch payOS / tham chiếu:
            </span>
            <p className="font-mono font-medium text-slate-800 dark:text-slate-200 mt-0.5 break-all">
              {order.payosOrderCode ? `#${order.payosOrderCode}` : '—'}
              {order.safePaymentRef ? ` · ${order.safePaymentRef}` : ''}
            </p>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500">Thời gian tạo đơn:</span>
            <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
              {formatDateTimeVi(order.createdAt)}
            </p>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500">Lần cập nhật cuối:</span>
            <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
              {formatDateTimeVi(order.updatedAt || order.createdAt)}
            </p>
          </div>
          <div className="sm:col-span-2 pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-slate-400 dark:text-slate-500 block">
                ID đơn hàng (UUID 36 ký tự):
              </span>
              <p className="font-mono font-medium text-slate-700 dark:text-slate-300 mt-0.5 break-all">
                {order.id}
              </p>
            </div>
            <button
              type="button"
              onClick={onCopyOrderId}
              title="Sao chép ID đơn hàng (UUID)"
              className="control-icon-compact shrink-0 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              {copiedId ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          {(order.errorReason || order.safeReasonCode) && (
            <div className="sm:col-span-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-400 dark:text-slate-500">Ghi nhận:</span>
              <p className="font-medium text-amber-800 dark:text-amber-400 mt-0.5">
                {domainReasonLabel(order.errorReason ?? order.safeReasonCode ?? '')}
              </p>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            Xem chi tiết thanh toán:
          </span>
          <Link
            href={paymentsHref}
            onClick={onClose}
            className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-1 hover:underline"
          >
            Mở trang Thanh toán <ExternalLink className="w-3 h-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function OrderDetailFulfillmentSection({
  order,
  fulfillmentHref,
  computedPurchaseState,
  computedDeliveryState,
  onClose,
}: {
  order: AdminOrder;
  fulfillmentHref: string;
  computedPurchaseState: PurchaseUiState;
  computedDeliveryState: DeliveryUiState;
  onClose: () => void;
}) {
  return (
    <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <Truck className="w-4 h-4 text-brand-600 dark:text-brand-400" />
          Tiến trình Vận hành Đơn
        </h4>
        <Link
          href={fulfillmentHref}
          onClick={onClose}
          className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-1 hover:underline"
        >
          Mở Vận hành đơn <ExternalLink className="w-3 h-3" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <span className="text-slate-400 dark:text-slate-500 text-[11px] block mb-1">
            Mua từ nguồn:
          </span>
          <PurchaseStatusBadge status={computedPurchaseState} />
        </div>
        <div>
          <span className="text-slate-400 dark:text-slate-500 text-[11px] block mb-1">
            {order.deliveryChannel === 'WEBSITE'
              ? 'Giao qua Website / Tải số:'
              : order.deliveryChannel === 'TELEGRAM'
                ? 'Giao qua Telegram:'
                : 'Giao hàng:'}
          </span>
          <DeliveryStatusBadge
            status={computedDeliveryState}
            channel={order.deliveryChannel}
            readyToDownload={(order as { readyToDownload?: boolean }).readyToDownload}
          />
        </div>
      </div>

      {order.deliveredAt && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-400 dark:text-slate-500">Thời điểm giao thành công:</span>
          <span className="font-medium text-emerald-700 dark:text-emerald-400">
            {formatDateTimeVi(order.deliveredAt)}
          </span>
        </div>
      )}

      {order.safeReasonCode === 'DETAIL_UNAVAILABLE' && (
        <p className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50/70 dark:bg-amber-950/40 border-l-2 border-amber-400 px-2.5 py-1.5">
          Chưa có hồ sơ vận hành chi tiết cho đơn này trong hệ thống.
        </p>
      )}
    </div>
  );
}

export function OrderStockCheckSection({
  order,
  userRole,
  stockSectionRef,
  stockLoading,
  stockSyncing,
  stockError,
  stockResult,
  onCheckStock,
  onLiveSyncStock,
}: {
  order: AdminOrder;
  userRole: string | undefined;
  stockSectionRef: RefObject<HTMLDivElement>;
  stockLoading: boolean;
  stockSyncing: boolean;
  stockError: string | null;
  stockResult: { product: AdminProduct; supplierExternalId: string | null } | null;
  onCheckStock: () => void;
  onLiveSyncStock: () => void;
}) {
  return (
    <div
      ref={stockSectionRef}
      className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3"
    >
      <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <ShoppingBag className="w-4 h-4 text-brand-600 dark:text-brand-400" />
          Kiểm tra tồn kho sản phẩm
        </h4>
        {userRole === 'OWNER' && stockResult?.supplierExternalId && (
          <button
            type="button"
            disabled={stockLoading || stockSyncing}
            onClick={onLiveSyncStock}
            className="control-text text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-1 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${stockSyncing ? 'animate-spin' : ''}`} />
            <span>{stockSyncing ? 'Đang đồng bộ...' : 'Đồng bộ lại nguồn'}</span>
          </button>
        )}
      </div>

      {stockLoading ? (
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 py-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-brand-600 dark:text-brand-400" />
          <span>Đang kiểm tra tồn kho mới nhất từ kho hàng...</span>
        </div>
      ) : stockError ? (
        <div className="space-y-2 text-xs">
          <p className="text-rose-700 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/40 border-l-2 border-rose-500 p-2.5">
            {stockError}
          </p>
          {order.storeProductId && (
            <button
              type="button"
              onClick={onCheckStock}
              className="control-text text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline justify-center"
            >
              Thử kiểm tra lại
            </button>
          )}
        </div>
      ) : stockResult ? (
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
              {stockResult.product.title}
            </span>
            <SupplierStockBadge
              stale={stockResult.product.supplierAvailability?.freshness === 'STALE'}
              status={stockSyncing ? 'UPDATING' : (stockResult.product.stockStatus ?? 'UNKNOWN')}
              availableStock={stockResult.product.availableStock}
              reason={stockResult.product.supplierAvailability?.reason}
              checkedAt={
                stockResult.product.supplierAvailability?.checkedAt ??
                stockResult.product.lastSyncedAt
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50/80 dark:bg-slate-800/40 p-2.5">
            <div>
              <span className="text-slate-400 dark:text-slate-500 block">Tồn kho ghi nhận:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {stockResult.product.availableStock !== null &&
                stockResult.product.availableStock !== undefined
                  ? `${stockResult.product.availableStock} (đơn cần ${order.quantity})`
                  : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500 block">Lần kiểm tra gần nhất:</span>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {stockResult.product.supplierAvailability?.checkedAt ||
                stockResult.product.lastSyncedAt
                  ? formatDateTimeVi(
                      stockResult.product.supplierAvailability?.checkedAt ??
                        stockResult.product.lastSyncedAt,
                    )
                  : '—'}
              </span>
            </div>
          </div>

          {stockResult.product.availableStock !== null &&
            stockResult.product.availableStock !== undefined &&
            stockResult.product.availableStock < order.quantity && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/40 border-l-2 border-amber-400 px-2.5 py-1.5">
                Số lượng tồn kho hiện tại ({stockResult.product.availableStock}) nhỏ hơn số lượng đơn đặt ({order.quantity}).
              </p>
            )}

          {(!stockResult.product.stockStatus || stockResult.product.stockStatus === 'UNKNOWN') && (
            <p className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-800/40 border-l-2 border-slate-300 dark:border-slate-600 px-2.5 py-1.5">
              Chưa có xác nhận tồn kho mới từ nhà cung cấp; hệ thống không tự đánh dấu còn hàng.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function OrderDetailCustomerAndDeliverySection({ order }: { order: AdminOrder }) {
  return (
    <>
      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <User className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          Thông tin người mua
        </h4>
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1">
            <span className="text-slate-400 dark:text-slate-500 shrink-0">
              {order.channel === 'WEBSITE' ? 'Tài khoản người mua:' : 'Tên hiển thị:'}
            </span>
            <span className="font-medium text-slate-800 dark:text-slate-200 break-all min-w-0">
              {order.customerLabel || '—'}
            </span>
          </div>
          {order.customerTgId ? (
            <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1">
              <span className="text-slate-400 dark:text-slate-500 shrink-0">
                Mã định danh Telegram:
              </span>
              <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-none text-slate-700 dark:text-slate-300 break-all">
                {order.customerTgId}
              </code>
            </div>
          ) : (
            <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1">
              <span className="text-slate-400 dark:text-slate-500 shrink-0">
                Định danh Telegram:
              </span>
              <span className="text-slate-400 dark:text-slate-500 italic text-[11px]">
                {order.channel === 'WEBSITE'
                  ? 'Không áp dụng (kênh Website)'
                  : 'Chưa có thông tin'}
              </span>
            </div>
          )}
        </div>
      </div>

      {order.deliveredContent && (
        <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-2">
          <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Nội dung đã giao cho khách
          </h4>
          <div className="p-3 rounded-none bg-emerald-50/50 dark:bg-emerald-950/30 border-l-2 border-emerald-500 font-mono text-xs text-slate-800 dark:text-slate-100 break-all">
            {order.deliveredContent}
          </div>
        </div>
      )}
    </>
  );
}
