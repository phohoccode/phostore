'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { HelpCircle, RefreshCw, ChevronRight } from 'lucide-react';
import { CustomerOrderWebView } from '@sumistore/contracts';
import { CustomerHeader } from '@/components/customer/CustomerHeader';
import { OrderStatusBanner } from '@/components/customer/OrderStatusBanner';
import { OrderSummaryCard } from '@/components/customer/OrderSummaryCard';
import { DeliveryZipCard } from '@/components/customer/DeliveryZipCard';
import { ProductInfoAccordion } from '@/components/customer/ProductInfoAccordion';
import { CustomerPaymentCard } from '@/components/customer/CustomerPaymentCard';
import { CustomerErrorState } from '@/components/customer/CustomerErrorState';
import { CustomerOrderSkeleton } from '@/components/customer/CustomerOrderSkeleton';
import {
  CustomerApiError,
  customerRetryDelay,
  fetchCustomerLinkOrderDetail,
  fetchCustomerSession,
  isCustomerRetryable,
} from '@/lib/customer/client';

interface CustomerOrderDetailPageProps {
  params: {
    publicCode: string;
  };
}

export default function CustomerOrderDetailPage({ params }: CustomerOrderDetailPageProps) {
  const routeParams = useParams();
  const rawPublicCode = params?.publicCode || (routeParams?.publicCode as string);
  const publicCode = rawPublicCode ? decodeURIComponent(rawPublicCode) : '';

  const [order, setOrder] = useState<CustomerOrderWebView | null>(null);
  const [csrfToken, setCsrfToken] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const loadingRequestRef = useRef<{ publicCode: string } | null>(null);
  const retryRef = useRef({ failures: 0, after: 0 });

  const loadData = useCallback(
    async (isManualRefresh = false) => {
      if (loadingRequestRef.current?.publicCode === publicCode) return;
      if (!publicCode) {
        setErrorCode('NOT_FOUND');
        setLoading(false);
        return;
      }
      const request = { publicCode };
      loadingRequestRef.current = request;

      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorCode(null);

      try {
        const wait = Math.max(0, retryRef.current.after - Date.now());
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        // Concurrently fetch session CSRF token and order details
        const [tokenResult, orderResult] = await Promise.all([
          fetchCustomerSession().catch(() => ''),
          fetchCustomerLinkOrderDetail(publicCode),
        ]);

        if (loadingRequestRef.current !== request) return;
        if (tokenResult) setCsrfToken(tokenResult);
        setOrder(orderResult);
        retryRef.current = { failures: 0, after: 0 };
      } catch (err: unknown) {
        if (loadingRequestRef.current !== request) return;
        retryRef.current.failures++;
        retryRef.current.after = Date.now() + customerRetryDelay(retryRef.current.failures);
        if (err instanceof CustomerApiError) {
          setErrorCode(err.code);
        } else {
          setErrorCode('INTERNAL_ERROR');
        }
      } finally {
        if (loadingRequestRef.current === request) {
          setLoading(false);
          setRefreshing(false);
          loadingRequestRef.current = null;
        }
      }
    },
    [publicCode],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!order?.payment || !['PENDING', 'CREATE_PENDING', 'CREATE_UNKNOWN', 'PAYMENT_REVIEW'].includes(order.payment.status)) return;
    const timer = window.setInterval(() => loadData(true), 5000);
    return () => window.clearInterval(timer);
  }, [order?.payment, loadData]);

  const handleRefresh = () => {
    loadData(true);
  };

  const isOngoingStatus =
    order && ['PENDING_PAYMENT', 'PROCESSING', 'CANCELING'].includes(order.status);

  return (
    <div className="relative z-10 min-h-screen flex flex-col antialiased text-slate-800">
      <CustomerHeader />

      <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:py-8 sm:px-6 space-y-4">
        {/* Top refresh bar for ongoing orders */}
        {!loading && order && isOngoingStatus && (
          <div className="flex items-center justify-between px-1 text-xs text-slate-500">
            <span>Đơn hàng đang trong tiến trình xử lý</span>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 text-brand-600 hover:text-brand-700 font-medium active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Đang cập nhật...' : 'Cập nhật trạng thái'}</span>
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-subtle space-y-6">
          {loading ? (
            <CustomerOrderSkeleton />
          ) : errorCode ? (
            <CustomerErrorState
              code={errorCode}
              onRetry={isCustomerRetryable(errorCode) ? () => loadData(false) : undefined}
            />
          ) : !order ? (
            <CustomerErrorState code="NOT_FOUND" />
          ) : (
            <>
              {/* 1. Status Banner with 3-Step Progress */}
              <OrderStatusBanner order={order} />
              <CustomerPaymentCard order={order} />
              {order.canCancel && (
                <p className="border-l-4 border-slate-300 bg-slate-50 p-3 text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
                  <span>Muốn hủy đơn chưa thanh toán? Quay lại Telegram Bot, mở</span>
                  <span className="font-semibold text-slate-800">Đơn hàng</span>
                  <ChevronRight className="h-3 w-3 text-slate-400 inline shrink-0" />
                  <span className="font-semibold text-slate-800">Mở đơn</span>
                  <ChevronRight className="h-3 w-3 text-slate-400 inline shrink-0" />
                  <span className="font-semibold text-slate-800">Hủy đơn</span>
                  <span>để xác nhận.</span>
                </p>
              )}

              {/* 2. Authenticated Delivery ZIP Card (if DELIVERED and available) */}
              <DeliveryZipCard
                order={order}
                csrfToken={csrfToken}
                onRefreshSession={fetchCustomerSession}
              />

              {/* 3. Order Summary & Price Breakdown */}
              <OrderSummaryCard order={order} />

              {/* 4. Product Snapshot Details (Description, Usage Guide, Warranty) */}
              <ProductInfoAccordion order={order} />

              {/* 5. Support Section */}
              <footer className="pt-2 text-center space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                  <span>Hỗ trợ đơn hàng</span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
                  {order.supportText ||
                    'Nếu bạn cần giải đáp hoặc hỗ trợ về đơn hàng, vui lòng quay lại Telegram Bot để nhắn tin trực tiếp.'}
                </p>
              </footer>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
