import type { AdminOrderDto, AdminOrderDetail } from '@sumistore/contracts';
import type { AdminOrder } from '@/types/dashboard-view';
import { formatDateTimeVi } from './formatters';

export type PaidUndeliveredInfo = {
  isPaidUndelivered: boolean;
  label: string;
  subtext: string;
  badgeClass: string;
  reasonCode: string | null;
};

export function getPaidUndeliveredReason(order: {
  paymentStatus?: string;
  status?: string;
  purchaseState?: string;
  deliveryState?: string;
  errorReason?: string | null;
  safeReasonCode?: string | null;
  needsAttention?: boolean;
}): PaidUndeliveredInfo | null {
  const isPaid = order.paymentStatus === 'PAID' || order.status === 'PAID';
  const isDelivered = order.deliveryState === 'DELIVERED' || order.status === 'DELIVERED';
  if (!isPaid || isDelivered) return null;

  const rawReason = (order.safeReasonCode || order.errorReason || '').toUpperCase();

  // 1. Nguồn tạm hết hàng
  if (
    order.purchaseState !== 'RECONCILING' &&
    ['OUT_OF_STOCK', 'SUPPLIER_CONFIRMED_OUT_OF_STOCK', 'INSUFFICIENT_QTY'].includes(rawReason)
  ) {
    return {
      isPaidUndelivered: true,
      label: 'Đã thanh toán · Nguồn tạm hết',
      subtext: 'Nguồn tạm hết hàng.',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      reasonCode: order.safeReasonCode || order.errorReason || null,
    };
  }

  // 2. Chờ đối soát kết quả mua / giá / thủ công
  if (
    order.purchaseState === 'RECONCILING' ||
    rawReason.includes('TRANSPORT_UNKNOWN') ||
    rawReason.includes('RECONCIL') ||
    rawReason.includes('PRICE_CHANGED') ||
    rawReason.includes('MANUAL_REVIEW') ||
    rawReason.includes('AMOUNT_MISMATCH')
  ) {
    return {
      isPaidUndelivered: true,
      label: 'Đã thanh toán · Chờ đối soát',
      subtext: 'Cần đối soát kết quả mua.',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      reasonCode: order.safeReasonCode || order.errorReason || null,
    };
  }

  // 3. Lỗi giao hàng
  if (
    order.deliveryState === 'DELIVERY_FAILED' ||
    order.deliveryState === 'DELIVERY_UNCERTAIN' ||
    rawReason.includes('BOT_BLOCKED') ||
    rawReason.includes('DELIVERY_FAILED')
  ) {
    return {
      isPaidUndelivered: true,
      label: 'Đã thanh toán · Lỗi giao hàng',
      subtext: order.deliveryState === 'DELIVERY_UNCERTAIN' ? 'Chưa xác nhận kết quả gửi. Cần kiểm tra trước khi thử lại.' : 'Chưa gửi được tin cho khách.',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      reasonCode: order.safeReasonCode || order.errorReason || null,
    };
  }

  // 4. Chờ xử lý
  return {
    isPaidUndelivered: true,
    label: 'Đã thanh toán · Chờ xử lý',
    subtext: 'Đơn đã thanh toán, đang chờ xử lý.',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    reasonCode: order.safeReasonCode || order.errorReason || null,
  };
}

export function orderView(order: AdminOrderDto | AdminOrderDetail): AdminOrder {
  let latestReasonCode: string | null = null;
  if ('timeline' in order && Array.isArray(order.timeline)) {
    for (let i = order.timeline.length - 1; i >= 0; i--) {
      if (order.timeline[i]?.reasonCode) {
        latestReasonCode = order.timeline[i].reasonCode;
        break;
      }
    }
  }

  return {
    id: order.id,
    publicCode: order.publicCode,
    customerLabel: 'Khách hàng',
    productTitle: order.productTitle ?? 'Chưa có tên sản phẩm',
    quantity: order.quantity,
    amountVnd: order.amountVnd,
    status: order.orderState,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    needsAttention: order.needsAttention,
    paymentChannel: { TELEGRAM_QR: 'payOS VietQR', TELEGRAM_STARS: 'Telegram Stars', WEBSITE: 'Website', UNKNOWN: 'Chưa xác định' }[order.channel],
    paymentMode: order.mode,
    paymentStatus: order.paymentStatus,
    purchaseState: order.purchaseStatus === 'PURCHASED' ? 'CONFIRMED' : order.purchaseStatus,
    deliveryState: order.deliveryState,
    errorReason: latestReasonCode,
    safeReasonCode: latestReasonCode,
    ...('timeline' in order ? {
      paymentId: order.paymentId ?? undefined,
      timeline: order.timeline.map(event => ({
        step: event.kind.startsWith('DELIVERY') ? 'Cập nhật giao hàng' : event.kind.startsWith('WEBHOOK') ? 'Cập nhật thanh toán' : 'Cập nhật xử lý đơn',
        time: formatDateTimeVi(event.createdAt),
        status: /FAILED|REVIEW|UNCERTAIN/.test(event.nextState ?? event.kind) ? 'failed' as const : 'completed' as const,
        note: event.reasonCode ?? undefined,
      })),
    } : {}),
  };
}


export function fulfillmentView(i: import('@sumistore/contracts').FulfillmentView): import('@/types/dashboard-view').FulfillmentUiRow {
  return {
          id: i.orderId,
          orderId: i.orderId,
          publicCode: i.publicCode,
          productTitle: i.productTitle,
          customerTg: 'Chưa cung cấp',
          quantity: i.quantity,
          amountVnd: null,
          paymentState: i.paymentStatus,
          purchaseState: [
            'NOT_STARTED',
            'QUEUED',
            'PURCHASING',
            'RECONCILING',
            'PURCHASE_FAILED',
          ].includes(i.purchaseStatus)
            ? (i.purchaseStatus as any)
            : 'CONFIRMED',
          deliveryState:
            i.purchaseStatus === 'DELIVERING'
              ? 'DELIVERING'
              : i.purchaseStatus === 'DELIVERED'
                ? 'DELIVERED'
                : i.purchaseStatus === 'DELIVERY_FAILED'
                  ? 'DELIVERY_FAILED'
                  : i.purchaseStatus === 'DELIVERY_UNCERTAIN'
                    ? 'DELIVERY_UNCERTAIN'
                    : i.purchaseStatus === 'READY_TO_DELIVER'
                      ? 'READY'
                      : 'NOT_STARTED',
          mode: i.mode,
          needsAttention: i.needsAttention,
          safeReasonCode: i.safeReasonCode,
          supplierRef: i.supplierOrderRefRedacted,
          attempts: i.purchaseAttemptCount + i.deliveryAttemptCount,
          createdAt: i.createdAt,
          updatedAt: i.updatedAt,
          timeline: [],
        };
}
