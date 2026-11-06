'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { HelpCircle, RefreshCw } from 'lucide-react';
import { CustomerOrderWebView } from '@sumistore/contracts';
import { CustomerHeader } from '@/components/customer/CustomerHeader';
import { OrderStatusBanner } from '@/components/customer/OrderStatusBanner';
import { OrderSummaryCard } from '@/components/customer/OrderSummaryCard';
import { DeliveryZipCard } from '@/components/customer/DeliveryZipCard';
import { ProductInfoAccordion } from '@/components/customer/ProductInfoAccordion';
import { CustomerErrorState } from '@/components/customer/CustomerErrorState';
import { CustomerOrderSkeleton } from '@/components/customer/CustomerOrderSkeleton';
import {
  CustomerApiError,
  fetchCustomerOrderDetail,
  fetchCustomerSession,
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

  const loadData = useCallback(async (isManualRefresh = false) => {
    if (!publicCode) {
      setErrorCode('NOT_FOUND');
      setLoading(false);
      return;
    }

    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorCode(null);

    try {
      // Concurrently fetch session CSRF token and order details
      const [tokenResult, orderResult] = await Promise.all([
        fetchCustomerSession().catch(() => ''),
        fetchCustomerOrderDetail(publicCode),
      ]);

      if (tokenResult) setCsrfToken(tokenResult);
      setOrder(orderResult);
    } catch (err: unknown) {
      if (err instanceof CustomerApiError) {
        setErrorCode(err.code);
      } else {
        setErrorCode('SERVICE_UNAVAILABLE');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [publicCode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = () => {
    loadData(true);
  };

  const isOngoingStatus = order && (order.status === 'PENDING_PAYMENT' || order.status === 'PROCESSING');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col antialiased text-slate-800">
      <CustomerHeader />

      <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
        {loading ? (
          <CustomerOrderSkeleton />
        ) : errorCode ? (
          <CustomerErrorState
            code={errorCode}
            onRetry={() => loadData(false)}
          />
        ) : !order ? (
          <CustomerErrorState
            code="NOT_FOUND"
          />
        ) : (
          <>
            {/* Top refresh bar for ongoing orders */}
            {isOngoingStatus && (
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

            {/* 1. Status Banner with 3-Step Progress */}
            <OrderStatusBanner order={order} />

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
            <footer className="rounded-2xl bg-white/70 border border-slate-200/80 p-4 text-center space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                <span>Hỗ trợ đơn hàng</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
                {order.supportText || 'Nếu bạn cần giải đáp hoặc hỗ trợ về đơn hàng, vui lòng quay lại Telegram Bot để nhắn tin trực tiếp.'}
              </p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}

