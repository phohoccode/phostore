'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  downloadCustomerOrderArtifact,
  fetchCustomerOrderDelivery,
  fetchCustomerOrderDetail,
  triggerBlobDownload,
  type CustomerOrderDelivery,
  type CustomerOrderDetail,
} from './customer-dashboard-client';

export type OrderDeliveryViewState = {
  isAvailable: boolean;
  isProcessing: boolean;
  isReview: boolean;
  reviewTitle: string;
  reviewDescription: string;
  supportTelegramUrl: string;
  isPendingOrder: boolean;
  showPaymentDeadline: boolean;
};

/**
 * Derives customer-facing fulfillment/review presentation flags while keeping
 * payment reconciliation separate from supplier purchase/delivery failures.
 */
export function deriveOrderDeliveryViewState(
  order: CustomerOrderDetail,
  delivery: CustomerOrderDelivery | null,
): OrderDeliveryViewState {
  const deliveryAccess =
    delivery?.access || (order.state === 'DELIVERED' ? 'AVAILABLE' : 'UNAVAILABLE');
  const isAvailable = deliveryAccess === 'AVAILABLE';
  const isProcessing =
    deliveryAccess === 'PROCESSING' ||
    (!delivery && (order.state === 'PROCESSING' || order.state === 'PAID')) ||
    (order.paymentState === 'PAID' &&
      order.purchaseState === 'PURCHASED' &&
      !['DELIVERED', 'DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(order.fulfillmentState));

  const paymentReview =
    order.paymentState !== 'PAID' &&
    ['PAYMENT_RECONCILING', 'PAYMENT_MISMATCH'].includes(order.paymentState);
  const isSupplierProcessing =
    order.paymentState === 'PAID' && order.purchaseState === 'RECONCILING';
  const purchaseReview = order.paymentState === 'PAID' && order.purchaseState === 'PURCHASE_FAILED';
  const deliveryReview =
    order.paymentState === 'PAID' &&
    ['DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(order.fulfillmentState);
  const isReview = paymentReview || isSupplierProcessing || purchaseReview || deliveryReview;

  const reviewTitle = paymentReview
    ? 'Đang kiểm tra thanh toán'
    : isSupplierProcessing
      ? 'Đơn hàng đang được xử lý'
      : purchaseReview
        ? 'Đơn hàng cần hỗ trợ xử lý'
        : 'Đã thanh toán — cần hỗ trợ giao sản phẩm';

  const reviewDescription = paymentReview
    ? 'Hệ thống đang kiểm tra giao dịch với cổng thanh toán. Bạn không cần chuyển khoản lại trong lúc này.'
    : isSupplierProcessing
      ? 'Đơn hàng đã được ghi nhận và đang trong quá trình chuẩn bị sản phẩm. Hệ thống sẽ tự động cập nhật ngay khi hoàn tất.'
      : purchaseReview
        ? 'Hệ thống đã nhận thanh toán nhưng đơn hàng đang chờ kiểm tra thêm. Bạn vui lòng liên hệ hỗ trợ để được xử lý nhanh nhất.'
        : 'Hệ thống đã nhận thanh toán. Quá trình giao sản phẩm đang được kiểm tra, bạn vui lòng liên hệ hỗ trợ để nhận hàng sớm nhất.';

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

  return {
    isAvailable,
    isProcessing,
    isReview,
    reviewTitle,
    reviewDescription,
    supportTelegramUrl,
    isPendingOrder,
    showPaymentDeadline,
  };
}

/**
 * Manages customer order detail loading, conditional delivery probe, 3-second
 * background polling for pending/processing states, and encrypted artifact download.
 */
export function useCustomerOrderDetail(orderId: string) {
  const [order, setOrder] = useState<CustomerOrderDetail | null>(null);
  const [delivery, setDelivery] = useState<CustomerOrderDelivery | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeliveryLoading, setIsDeliveryLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);
  const deliveryRef = useRef<CustomerOrderDelivery | null>(null);
  deliveryRef.current = delivery;

  const loadData = useCallback(
    async (options?: { silent?: boolean; isManual?: boolean }) => {
      if (!orderId) return;
      const isSilent = options?.silent ?? false;
      const isManual = options?.isManual ?? false;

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

  const copyCode = useCallback(() => {
    if (!order?.publicCode) return;
    navigator.clipboard.writeText(order.publicCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [order?.publicCode]);

  const handleDownload = useCallback(async () => {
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
  }, [order?.publicCode, isDownloading]);

  const retryInitialLoad = useCallback(() => {
    hasLoadedRef.current = false;
    void loadData();
  }, [loadData]);

  return {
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
  };
}
