'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { AlertCircle, Clock } from 'lucide-react';
import {
  OrderDeliverySection,
  OrderDetailErrorState,
  OrderDetailHeader,
  OrderGuidesSection,
  OrderProgressSteps,
  OrderPurchasedProductSection,
} from '@/components/customer-auth/account-order-detail-sections';
import { AccountPaymentCard } from '@/components/customer-auth/account-payment-card';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { OrderDetailSkeleton } from '@/components/customer-auth/account-skeletons';
import { formatDateTime } from '@/lib/customer-dashboard-client';
import {
  deriveOrderDeliveryViewState,
  useCustomerOrderDetail,
} from '@/lib/use-customer-order-detail';

export default function OrderDetailPage() {
  const params = useParams();
  const rawId = params?.id;
  const orderId = Array.isArray(rawId) ? rawId[0] : rawId || '';

  const {
    order,
    delivery,
    isLoading,
    isDeliveryLoading,
    isRefreshing,
    error,
    copied,
    isDownloading,
    downloadError,
    loadData,
    retryInitialLoad,
    copyCode,
    handleDownload,
  } = useCustomerOrderDetail(orderId);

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
        <OrderDetailErrorState error={error} onRetry={retryInitialLoad} />
      </AccountShell>
    );
  }

  const viewState = deriveOrderDeliveryViewState(order, delivery);

  return (
    <AccountShell
      title={`Đơn hàng #${order.publicCode}`}
      description="Xem chi tiết thanh toán, tiến trình xử lý và tài liệu bàn giao sản phẩm."
    >
      <div className="space-y-6 font-sans">
        <OrderDetailHeader order={order} copied={copied} onCopyCode={copyCode} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div
            className={`divide-y divide-slate-200/80 lg:col-span-7 xl:col-span-8 ${
              viewState.isPendingOrder ? 'order-2 lg:order-1' : 'order-1 lg:order-1'
            }`}
          >
            <OrderPurchasedProductSection order={order} />

            <OrderProgressSteps order={order} />

            <OrderDeliverySection
              orderState={order.state}
              viewState={viewState}
              isDeliveryLoading={isDeliveryLoading}
              isDownloading={isDownloading}
              downloadError={downloadError}
              isRefreshing={isRefreshing}
              onDownload={() => void handleDownload()}
              onRefresh={() => void loadData({ isManual: true })}
            />

            <OrderGuidesSection order={order} />
          </div>

          <div
            className={`space-y-4 lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24 lg:border-l lg:border-slate-200/80 lg:pl-8 ${
              viewState.isPendingOrder ? 'order-1 lg:order-2' : 'order-2 lg:order-2'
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

            {(viewState.showPaymentDeadline || order.canceledAt) && (
              <div className="border-l-2 border-amber-400 bg-amber-50/40 pl-3 py-2 text-xs">
                {viewState.showPaymentDeadline && order.expiresAt && (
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
