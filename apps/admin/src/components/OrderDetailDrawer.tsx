'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  X,
  Clock,
  User,
  ShoppingBag,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  ShieldAlert,
  Info,
  QrCode,
  Lock,
  Truck,
  RefreshCw,
} from 'lucide-react';
import { AdminOrder, AdminProduct, PurchaseUiState, DeliveryUiState } from '@/types/dashboard-view';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatOrderPaymentStateLabel,
} from '@/lib/formatters';
import {
  OrderStatusBadge,
  PurchaseStatusBadge,
  DeliveryStatusBadge,
  PaidUndeliveredBadge,
  SupplierStockBadge,
  ChannelBadge,
} from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { ModalDialog } from './ModalDialog';
import { OperationalTimeline } from './OperationalTimeline';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { AdminApiError } from '@/lib/admin-errors';
import { friendlyError } from '@/lib/admin-feedback';
import { pollCatalogSyncRun } from '@/lib/catalog-sync-poll';
import { getPaidUndeliveredReason } from '@/lib/order-view';
import { productView } from '@/lib/product-view';
import { domainReasonLabel } from '@/lib/admin-display';

interface OrderDetailDrawerProps {
  order: AdminOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenResolution?: (orderId: string) => void;
}

export function OrderDetailDrawer({
  order,
  isOpen,
  onClose,
  onOpenResolution,
}: OrderDetailDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [stockPanelOpen, setStockPanelOpen] = useState(false);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockSyncing, setStockSyncing] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [stockResult, setStockResult] = useState<{
    product: AdminProduct;
    supplierExternalId: string | null;
  } | null>(null);
  const stockRequestRef = useRef<AbortController | null>(null);
  const stockSectionRef = useRef<HTMLDivElement | null>(null);
  const copy = useAdminClipboard();
  const dataProvider = useAdminDataProvider();
  const { user, handleAuthError } = useAdminAuth();

  useEffect(() => {
    stockRequestRef.current?.abort();
    stockRequestRef.current = null;
    setStockPanelOpen(false);
    setStockLoading(false);
    setStockSyncing(false);
    setStockError(null);
    setStockResult(null);
  }, [order?.id, isOpen]);

  useEffect(() => {
    return () => {
      stockRequestRef.current?.abort();
    };
  }, []);

  const handleCheckStock = useCallback(async () => {
    if (!order) return;
    setStockPanelOpen(true);
    setStockError(null);
    if (!order.storeProductId) {
      setStockResult(null);
      setStockError('Đơn hàng không gắn mã sản phẩm để tra cứu tồn kho.');
      return;
    }

    stockRequestRef.current?.abort();
    const controller = new AbortController();
    stockRequestRef.current = controller;
    setStockLoading(true);
    try {
      const dto = await dataProvider.getCatalogProduct(order.storeProductId, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setStockResult({
        product: productView(dto),
        supplierExternalId: dto.supplier?.externalId ?? null,
      });
      setTimeout(() => {
        stockSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (handleAuthError(err)) return;
      setStockError(friendlyError(err));
    } finally {
      if (stockRequestRef.current === controller) {
        setStockLoading(false);
      }
    }
  }, [order, dataProvider, handleAuthError]);

  const handleLiveSyncStock = useCallback(async () => {
    if (!order?.storeProductId || !stockResult?.supplierExternalId || user?.role !== 'OWNER') {
      return;
    }
    stockRequestRef.current?.abort();
    const controller = new AbortController();
    stockRequestRef.current = controller;
    setStockSyncing(true);
    setStockError(null);
    try {
      let runId: string | null = null;
      try {
        const started = await dataProvider.triggerCatalogSync(
          { kind: 'PRODUCT', productId: stockResult.supplierExternalId },
          { signal: controller.signal },
        );
        runId = started.id;
      } catch (err: unknown) {
        if (err instanceof AdminApiError && err.code === 'SYNC_ALREADY_RUNNING') {
          const runs = await dataProvider.getCatalogSyncRuns({ signal: controller.signal });
          const running = runs.find((r) => r.status === 'RUNNING');
          runId = running?.id ?? null;
        } else {
          throw err;
        }
      }

      if (runId) {
        const finalRun = await pollCatalogSyncRun({
          read: (sig) => dataProvider.getCatalogSyncRun(runId!, { signal: sig }),
          onProgress: () => undefined,
          signal: controller.signal,
          timeoutMs: 60_000,
        });
        if (finalRun.status === 'FAILED') {
          setStockError('Đồng bộ tồn kho từ nguồn thất bại. Vui lòng thử lại sau.');
        }
      }

      const refreshed = await dataProvider.getCatalogProduct(order.storeProductId, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setStockResult({
          product: productView(refreshed),
          supplierExternalId: refreshed.supplier?.externalId ?? stockResult.supplierExternalId,
        });
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (handleAuthError(err)) return;
      setStockError(friendlyError(err));
    } finally {
      if (stockRequestRef.current === controller) {
        setStockSyncing(false);
      }
    }
  }, [
    order?.storeProductId,
    stockResult?.supplierExternalId,
    user?.role,
    dataProvider,
    handleAuthError,
  ]);

  if (!isOpen || !order) return null;

  const handleCopyCode = async () => {
    setCopyError(false);
    try {
      if (!(await copy(order.publicCode))) throw new Error('CLIPBOARD_FAILED');
      setCopied(true);

      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  const isReconciling = order.status === 'RECONCILING';
  const isFailed = order.status === 'PURCHASE_FAILED' || order.status === 'DELIVERY_FAILED';
  const isRefundPending = order.status === 'REFUND_PENDING';
  const paidUndelivered = getPaidUndeliveredReason(order);

  // Map or derive P05 purchase & delivery states
  const computedPurchaseState: PurchaseUiState =
    order.purchaseState ||
    (order.status === 'RECONCILING'
      ? 'RECONCILING'
      : order.status === 'PURCHASE_FAILED'
        ? 'PURCHASE_FAILED'
        : order.status === 'PENDING_PAYMENT'
          ? 'NOT_STARTED'
          : order.status === 'QUEUED'
            ? 'QUEUED'
            : order.status === 'PURCHASING'
              ? 'PURCHASING'
              : order.status === 'PURCHASED' ||
                  order.status === 'DELIVERED' ||
                  order.status === 'DELIVERING'
                ? 'CONFIRMED'
                : 'UNKNOWN');

  const computedDeliveryState: DeliveryUiState =
    order.deliveryState ||
    (order.status === 'DELIVERED'
      ? 'DELIVERED'
      : order.status === 'DELIVERING'
        ? 'DELIVERING'
        : order.status === 'DELIVERY_FAILED'
          ? 'DELIVERY_FAILED'
          : 'NOT_STARTED');

  const fulfillmentHref = order.publicCode
    ? `/admin/fulfillment?order=${encodeURIComponent(order.publicCode)}&orderId=${encodeURIComponent(order.id)}`
    : `/admin/fulfillment?orderId=${encodeURIComponent(order.id)}`;

  const paymentsHref = order.publicCode
    ? `/admin/payments?order=${encodeURIComponent(order.publicCode)}&search=${encodeURIComponent(order.publicCode)}`
    : `/admin/payments?search=${encodeURIComponent(order.id)}`;

  return (
    <ModalDialog label="Chi tiết đơn hàng" onClose={onClose}>
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-lg max-h-[90vh] sm:max-h-full sm:h-full bg-white shadow-2xl flex flex-col border-t border-slate-200 sm:border-t-0 sm:border-l sm:border-slate-200 rounded-t-2xl sm:rounded-none relative overflow-hidden">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col bg-slate-50/60 shrink-0">
            {/* Mobile Drag Handle Indicator */}
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
            <div className="flex items-center justify-between w-full">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900">Chi tiết đơn hàng</h3>
                  <ChannelBadge channel={order.channel} />
                  {paidUndelivered ? (
                    <PaidUndeliveredBadge order={order} />
                  ) : (
                    <OrderStatusBadge status={order.status} />
                  )}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
                  <span className="font-mono font-medium text-slate-700">{order.publicCode}</span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    title="Sao chép mã đơn"
                    className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {copied && (
                    <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                      Đã chép!
                    </span>
                  )}
                  {copyError && <span role="status">Không thể sao chép</span>}
                  <span>•</span>
                  <span className="flex items-center gap-1 text-slate-400">
                    <Clock className="w-3 h-3" />
                    {formatDateTimeVi(order.createdAt)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng chi tiết đơn hàng"
                data-dialog-initial-focus
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all hover:scale-105 active:scale-95"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {order.detailLoading ? (
              <DrawerDetailLoadingSkeleton type="order" />
            ) : (
              <>
                {order.detailError && <p role="alert">{order.detailError}</p>}

                {/* Paid-but-undelivered / Recovery Alert Banner */}
                {paidUndelivered ? (
                  <div
                    className={`rounded-2xl p-4 border ring-1 space-y-2.5 ${
                      paidUndelivered.badgeClass.includes('rose')
                        ? 'bg-rose-50/90 border-rose-300 ring-rose-200'
                        : paidUndelivered.badgeClass.includes('amber')
                          ? 'bg-amber-50/90 border-amber-300 ring-amber-200'
                          : 'bg-blue-50/90 border-blue-300 ring-blue-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs">
                      <ShieldAlert
                        className={`w-4 h-4 shrink-0 ${
                          paidUndelivered.badgeClass.includes('rose')
                            ? 'text-rose-600'
                            : paidUndelivered.badgeClass.includes('amber')
                              ? 'text-amber-700'
                              : 'text-blue-600'
                        }`}
                      />
                      <span>{paidUndelivered.label}</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {paidUndelivered.subtext}
                    </p>
                    {order.errorReason && (
                      <p className="text-[11px] font-medium text-slate-600 bg-white/80 p-2 rounded-lg border border-slate-200/80">
                        Lý do: {domainReasonLabel(order.errorReason)}
                      </p>
                    )}
                  </div>
                ) : isReconciling ? (
                  <div className="rounded-2xl p-4 bg-amber-50/80 border border-amber-300 ring-1 ring-amber-200 space-y-2.5">
                    <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                      <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
                      <span>Đơn hàng cần đối soát</span>
                    </div>
                    <p className="text-xs text-amber-800/90 leading-relaxed">
                      Kiểm tra kết quả mua trước khi thao tác tiếp để tránh phát sinh giao dịch
                      trùng.
                    </p>
                  </div>
                ) : order.status === 'DELIVERY_FAILED' ? (
                  <div className="rounded-2xl p-4 bg-rose-50/90 border border-rose-300 ring-1 ring-rose-200 space-y-2.5">
                    <div className="flex items-center gap-2 text-rose-950 font-bold text-sm">
                      <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                      <span>Chưa gửi được hàng cho khách</span>
                    </div>
                    <p className="text-xs text-rose-900 leading-relaxed">
                      Kiểm tra kết quả gửi và khả năng nhận tin của khách.
                    </p>
                  </div>
                ) : null}

                {/* Order summary card */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <ShoppingBag className="w-4 h-4 text-slate-500" />
                    Thông tin sản phẩm & thanh toán
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between items-start pb-2 border-b border-slate-100">
                      <div>
                        <div className="font-medium text-slate-800">{order.productTitle}</div>
                        <div className="text-slate-400 text-[11px]">Số lượng: {order.quantity}</div>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-sm text-slate-900">
                          {formatCurrencyVnd(order.amountVnd, 'Chưa xác định')}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                      <div>
                        <span className="text-slate-400">Kênh bán hàng:</span>
                        <div className="mt-1">
                          <ChannelBadge channel={order.channel} />
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400">Phương thức thanh toán:</span>
                        <p className="font-medium text-slate-800 flex items-center gap-1 mt-0.5">
                          <QrCode className="w-3.5 h-3.5 text-brand-600" />
                          {order.paymentChannel || '—'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Trạng thái thanh toán:</span>
                        <p className="font-medium text-slate-700 mt-0.5">
                          {formatOrderPaymentStateLabel(order.paymentStatus)}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Thời gian xác nhận thanh toán:</span>
                        <p
                          className={`font-medium mt-0.5 ${order.paidAt ? 'text-slate-800 font-semibold' : 'text-slate-500 italic'}`}
                        >
                          {order.paidAt
                            ? formatDateTimeVi(order.paidAt)
                            : order.paymentStatus === 'PAID'
                              ? 'Chờ xác nhận thanh toán'
                              : 'Chưa có xác nhận thanh toán'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Mã lệnh payOS / tham chiếu:</span>
                        <p className="font-mono font-medium text-slate-800 mt-0.5 break-all">
                          {order.payosOrderCode ? `#${order.payosOrderCode}` : '—'}
                          {order.safePaymentRef ? ` · ${order.safePaymentRef}` : ''}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Thời gian tạo đơn:</span>
                        <p className="font-medium text-slate-700 mt-0.5">
                          {formatDateTimeVi(order.createdAt)}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">Lần cập nhật cuối:</span>
                        <p className="font-medium text-slate-700 mt-0.5">
                          {formatDateTimeVi(order.updatedAt || order.createdAt)}
                        </p>
                      </div>
                      {(order.errorReason || order.safeReasonCode) && (
                        <div className="col-span-2 pt-1 border-t border-slate-100">
                          <span className="text-slate-400">Ghi nhận:</span>
                          <p className="font-medium text-amber-800 mt-0.5">
                            {domainReasonLabel(order.errorReason ?? order.safeReasonCode ?? '')}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Direct link to /payments */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">Xem chi tiết thanh toán:</span>
                      <Link
                        href={paymentsHref}
                        onClick={onClose}
                        className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 hover:underline"
                      >
                        Mở trang Thanh toán <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                </div>

                {/* P05 Fulfillment Status & Deep Link Card */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-brand-600" />
                      Tiến trình Vận hành Đơn
                    </h4>
                    <Link
                      href={fulfillmentHref}
                      onClick={onClose}
                      className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 hover:underline"
                    >
                      Mở Vận hành đơn <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 text-[11px] block mb-1">Mua SumiStore:</span>
                      <PurchaseStatusBadge status={computedPurchaseState} />
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px] block mb-1">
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
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-slate-400">Thời điểm giao thành công:</span>
                      <span className="font-medium text-emerald-700">
                        {formatDateTimeVi(order.deliveredAt)}
                      </span>
                    </div>
                  )}

                  {order.safeReasonCode === 'DETAIL_UNAVAILABLE' && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      Chưa có hồ sơ vận hành chi tiết cho đơn này trong hệ thống.
                    </p>
                  )}
                </div>

                {/* Live Catalog Stock Check Card */}
                {stockPanelOpen && (
                  <div
                    ref={stockSectionRef}
                    className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <ShoppingBag className="w-4 h-4 text-brand-600" />
                        Kiểm tra tồn kho sản phẩm
                      </h4>
                      {user?.role === 'OWNER' && stockResult?.supplierExternalId && (
                        <button
                          type="button"
                          disabled={stockLoading || stockSyncing}
                          onClick={handleLiveSyncStock}
                          className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${stockSyncing ? 'animate-spin' : ''}`} />
                          <span>{stockSyncing ? 'Đang đồng bộ...' : 'Đồng bộ lại nguồn'}</span>
                        </button>
                      )}
                    </div>

                    {stockLoading ? (
                      <div className="flex items-center gap-2 text-xs text-slate-600 py-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-brand-600" />
                        <span>Đang tải dữ liệu tồn kho mới nhất từ catalog...</span>
                      </div>
                    ) : stockError ? (
                      <div className="space-y-2 text-xs">
                        <p className="text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                          {stockError}
                        </p>
                        {order.storeProductId && (
                          <button
                            type="button"
                            onClick={handleCheckStock}
                            className="text-xs font-semibold text-brand-600 hover:underline"
                          >
                            Thử kiểm tra lại
                          </button>
                        )}
                      </div>
                    ) : stockResult ? (
                      <div className="space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium text-slate-800 truncate">
                            {stockResult.product.title}
                          </span>
                          <SupplierStockBadge
                            stale={stockResult.product.supplierAvailability?.freshness === 'STALE'}
                            status={
                              stockSyncing
                                ? 'UPDATING'
                                : (stockResult.product.stockStatus ?? 'UNKNOWN')
                            }
                            availableStock={stockResult.product.availableStock}
                            reason={stockResult.product.supplierAvailability?.reason}
                            checkedAt={
                              stockResult.product.supplierAvailability?.checkedAt ??
                              stockResult.product.lastSyncedAt
                            }
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                          <div>
                            <span className="text-slate-400 block">Tồn kho ghi nhận:</span>
                            <span className="font-semibold text-slate-800">
                              {stockResult.product.availableStock !== null &&
                              stockResult.product.availableStock !== undefined
                                ? `${stockResult.product.availableStock} (đơn cần ${order.quantity})`
                                : '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Lần kiểm tra gần nhất:</span>
                            <span className="font-medium text-slate-700">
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
                            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                              Số lượng tồn kho hiện tại ({stockResult.product.availableStock}) nhỏ
                              hơn số lượng đơn đặt ({order.quantity}).
                            </p>
                          )}

                        {(!stockResult.product.stockStatus ||
                          stockResult.product.stockStatus === 'UNKNOWN') && (
                          <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                            Chưa có xác nhận tồn kho mới từ nhà cung cấp; hệ thống không tự đánh dấu
                            còn hàng.
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Customer details card */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <User className="w-4 h-4 text-slate-500" />
                    Thông tin người mua
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">
                        {order.channel === 'WEBSITE' ? 'Tài khoản người mua:' : 'Tên hiển thị:'}
                      </span>
                      <span className="font-medium text-slate-800">
                        {order.customerLabel || '—'}
                      </span>
                    </div>
                    {order.customerTgId ? (
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400">Mã định danh Telegram:</span>
                        <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                          {order.customerTgId}
                        </code>
                      </div>
                    ) : (
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400">Định danh Telegram:</span>
                        <span className="text-slate-400 italic text-[11px]">
                          {order.channel === 'WEBSITE'
                            ? 'Không áp dụng (kênh Website)'
                            : 'Chưa thu thập'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Delivered content if completed */}
                {order.deliveredContent && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                    <h4 className="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Nội dung đã giao cho khách
                    </h4>
                    <div className="p-2.5 rounded-xl bg-white border border-emerald-200 font-mono text-xs text-slate-800 break-all">
                      {order.deliveredContent}
                    </div>
                  </div>
                )}

                {/* Persisted order events */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Quy trình xử lý đơn hàng
                  </h4>
                  {!order.detailLoading && !order.detailError && (
                    <OperationalTimeline
                      items={(order.timeline ?? []).map((tl, idx) => ({
                        id: tl.id ?? `order-tl-${idx}`,
                        label: tl.step,
                        time: tl.time,
                        status: tl.status,
                        note: tl.note,
                        referenceHash: tl.referenceHash ?? null,
                      }))}
                      emptyMessage="Chưa có sự kiện xử lý"
                    />
                  )}
                </div>
              </>
            )}
          </div>

          {/* Footer actions */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={stockLoading || stockSyncing}
                onClick={handleCheckStock}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-slate-500" />
                <span>{stockLoading ? 'Đang kiểm tra...' : 'Kiểm tra tồn kho'}</span>
              </button>

              <Link
                href={fulfillmentHref}
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-brand-700 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <Truck className="w-3.5 h-3.5 text-brand-600" />
                <span>Mở Vận hành đơn</span>
              </Link>

              {onOpenResolution &&
                (order.status === 'REFUND_PENDING' ||
                  order.status === 'RECONCILING' ||
                  order.status === 'PURCHASE_FAILED' ||
                  order.status === 'DELIVERY_FAILED' ||
                  order.status === 'DELIVERY_UNCERTAIN' ||
                  (order.refundState && order.refundState !== 'NONE') ||
                  order.needsAttention) && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenResolution(order.id);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-purple-600" />
                    <span>Xử lý & Hoàn tiền</span>
                  </button>
                )}
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
