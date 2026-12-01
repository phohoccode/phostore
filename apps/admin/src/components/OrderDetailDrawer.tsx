'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { X, Clock, ShoppingBag, Copy, ShieldAlert, Truck, Check } from 'lucide-react';
import type { AdminOrder, PurchaseUiState, DeliveryUiState } from '@/types/dashboard-view';
import { formatDateTimeVi } from '@/lib/formatters';
import { OrderStatusBadge, PaidUndeliveredBadge, ChannelBadge } from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { ModalDialog } from './ModalDialog';
import { OperationalTimeline } from './OperationalTimeline';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useOrderStockCheck } from '@/lib/use-order-stock-check';
import { getPaidUndeliveredReason } from '@/lib/order-view';
import { OrderPurchaseInputsSection } from './OrderPurchaseInputsSection';
import {
  OrderDetailAlertBanner,
  OrderDetailCustomerAndDeliverySection,
  OrderDetailFulfillmentSection,
  OrderDetailSummarySection,
  OrderStockCheckSection,
} from './OrderDetailSections';

interface OrderDetailDrawerProps {
  order: AdminOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenResolution?: (orderId: string) => void;
}

function derivePurchaseState(order: AdminOrder): PurchaseUiState {
  if (order.purchaseState) return order.purchaseState;
  if (order.status === 'RECONCILING') return 'RECONCILING';
  if (order.status === 'PURCHASE_FAILED') return 'PURCHASE_FAILED';
  if (order.status === 'PENDING_PAYMENT') return 'NOT_STARTED';
  if (order.status === 'QUEUED') return 'QUEUED';
  if (order.status === 'PURCHASING') return 'PURCHASING';
  if (order.status === 'PURCHASED' || order.status === 'DELIVERED' || order.status === 'DELIVERING')
    return 'CONFIRMED';
  return 'UNKNOWN';
}

function deriveDeliveryState(order: AdminOrder): DeliveryUiState {
  if (order.deliveryState) return order.deliveryState;
  if (order.status === 'DELIVERED') return 'DELIVERED';
  if (order.status === 'DELIVERING') return 'DELIVERING';
  if (order.status === 'DELIVERY_FAILED') return 'DELIVERY_FAILED';
  return 'NOT_STARTED';
}

export function OrderDetailDrawer({
  order,
  isOpen,
  onClose,
  onOpenResolution,
}: OrderDetailDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const copy = useAdminClipboard();
  const dataProvider = useAdminDataProvider();
  const { user, handleAuthError } = useAdminAuth();

  const {
    stockPanelOpen,
    stockLoading,
    stockSyncing,
    stockError,
    stockResult,
    stockSectionRef,
    handleCheckStock,
    handleLiveSyncStock,
  } = useOrderStockCheck({
    order,
    isOpen,
    userRole: user?.role,
    dataProvider,
    handleAuthError,
  });

  if (!isOpen || !order) return null;

  const handleCopyValue = async (value: string, setFlag: (next: boolean) => void) => {
    setCopyError(false);
    try {
      if (!(await copy(value))) throw new Error('CLIPBOARD_FAILED');
      setFlag(true);
      setTimeout(() => setFlag(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  const paidUndelivered = getPaidUndeliveredReason(order);
  const computedPurchaseState = derivePurchaseState(order);
  const computedDeliveryState = deriveDeliveryState(order);

  const fulfillmentHref = order.publicCode
    ? `/admin/fulfillment?order=${encodeURIComponent(order.publicCode)}&orderId=${encodeURIComponent(order.id)}`
    : `/admin/fulfillment?orderId=${encodeURIComponent(order.id)}`;

  const paymentsHref = order.publicCode
    ? `/admin/payments?order=${encodeURIComponent(order.publicCode)}&search=${encodeURIComponent(order.publicCode)}`
    : `/admin/payments?search=${encodeURIComponent(order.id)}`;

  const showResolutionCta =
    Boolean(onOpenResolution) &&
    (order.status === 'REFUND_PENDING' ||
      order.status === 'RECONCILING' ||
      order.status === 'PURCHASE_FAILED' ||
      order.status === 'DELIVERY_FAILED' ||
      order.status === 'DELIVERY_UNCERTAIN' ||
      (order.refundState && order.refundState !== 'NONE') ||
      order.needsAttention);

  return (
    <ModalDialog label="Chi tiết đơn hàng" onClose={onClose}>
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-lg max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 rounded-none relative overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
            <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-none mx-auto mb-2.5 sm:hidden shrink-0" />
            <div className="flex items-start justify-between gap-2 w-full">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Chi tiết đơn hàng
                  </h3>
                  <ChannelBadge channel={order.channel} />
                  {paidUndelivered ? (
                    <PaidUndeliveredBadge order={order} />
                  ) : (
                    <OrderStatusBadge status={order.status} />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                    {order.publicCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyValue(order.publicCode, setCopied)}
                    title="Sao chép mã đơn"
                    className="control-icon-compact text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors justify-center"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {copyError && <span role="status">Không thể sao chép</span>}
                  <span>•</span>
                  <span className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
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
                className="control-icon text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {order.detailLoading ? (
              <DrawerDetailLoadingSkeleton type="order" />
            ) : (
              <>
                {order.detailError && <p role="alert">{order.detailError}</p>}

                <OrderDetailAlertBanner order={order} />

                <OrderDetailSummarySection
                  order={order}
                  paymentsHref={paymentsHref}
                  copiedId={copiedId}
                  onCopyOrderId={() => void handleCopyValue(order.id, setCopiedId)}
                  onClose={onClose}
                />

                <OrderPurchaseInputsSection purchaseInputs={order.purchaseInputs} />

                <OrderDetailFulfillmentSection
                  order={order}
                  fulfillmentHref={fulfillmentHref}
                  computedPurchaseState={computedPurchaseState}
                  computedDeliveryState={computedDeliveryState}
                  onClose={onClose}
                />

                {stockPanelOpen && (
                  <OrderStockCheckSection
                    order={order}
                    userRole={user?.role}
                    stockSectionRef={stockSectionRef}
                    stockLoading={stockLoading}
                    stockSyncing={stockSyncing}
                    stockError={stockError}
                    stockResult={stockResult}
                    onCheckStock={() => void handleCheckStock()}
                    onLiveSyncStock={() => void handleLiveSyncStock()}
                  />
                )}

                <OrderDetailCustomerAndDeliverySection order={order} />

                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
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

          <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={stockLoading || stockSyncing}
                onClick={() => void handleCheckStock()}
                className="control px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>{stockLoading ? 'Đang kiểm tra...' : 'Kiểm tra tồn kho'}</span>
              </button>

              <Link
                href={fulfillmentHref}
                onClick={onClose}
                className="control px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-brand-700 dark:text-brand-400 font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Truck className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                <span>Mở Vận hành đơn</span>
              </Link>

              {showResolutionCta && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenResolution?.(order.id);
                  }}
                  className="control px-3 border border-purple-200 dark:border-purple-800/80 bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-800 dark:text-purple-300 font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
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
