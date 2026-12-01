import type {
  AdminOrderDto,
  AdminOrderDetail,
  AdminPaymentDetail,
  AdminPaymentListItem,
  FulfillmentDetail,
  FulfillmentView,
  PaymentMetrics,
} from '@sumistore/contracts';
import type {
  AdminOrder,
  AdminPayment,
  FulfillmentUiRow,
  PaymentsSummary,
} from '@/types/dashboard-view';
import { domainReasonLabel, timelineEventLabel } from './admin-display';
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

  // 3. Lỗi giao hàng / giao bất định
  if (
    order.deliveryState === 'DELIVERY_FAILED' ||
    order.deliveryState === 'DELIVERY_UNCERTAIN' ||
    rawReason.includes('BOT_BLOCKED') ||
    rawReason.includes('DELIVERY_FAILED')
  ) {
    return {
      isPaidUndelivered: true,
      label:
        order.deliveryState === 'DELIVERY_UNCERTAIN'
          ? 'Đã thanh toán · Đang kiểm tra giao'
          : 'Đã thanh toán · Lỗi giao hàng',
      subtext:
        order.deliveryState === 'DELIVERY_UNCERTAIN'
          ? 'Chưa xác nhận kết quả gửi. Cần kiểm tra trước khi thử lại.'
          : 'Chưa gửi được tin cho khách.',
      badgeClass:
        order.deliveryState === 'DELIVERY_UNCERTAIN'
          ? 'bg-amber-50 text-amber-800 border-amber-200'
          : 'bg-rose-50 text-rose-700 border-rose-200',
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

function sortByCreatedAsc<T extends { createdAt: string; id?: string }>(events: readonly T[]): T[] {
  return [...events].sort((a, b) => {
    const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
    return (a.id ?? '').localeCompare(b.id ?? '');
  });
}

function eventStatusFor(
  kind: string,
  nextState: string | null | undefined,
): 'completed' | 'current' | 'failed' {
  const next = nextState ?? '';
  if (
    kind.startsWith('CREATE_FAILURE') ||
    /FAILED|MISMATCH|REFERENCE_REUSED|UNKNOWN_ORDER|ADDITIONAL_PAYMENT/.test(kind) ||
    /FAILED/.test(next)
  ) {
    return 'failed';
  }
  if (/REVIEW|UNCERTAIN|RECONCIL|CREATE_UNKNOWN/.test(next) || /UNCERTAIN|REVIEW/.test(kind)) {
    return 'current';
  }
  return 'completed';
}

export function orderView(order: AdminOrderDto | AdminOrderDetail): AdminOrder {
  const isDetail = 'timeline' in order;
  const sortedTimeline =
    isDetail && Array.isArray(order.timeline) ? sortByCreatedAsc(order.timeline) : [];

  let latestReasonCode: string | null = isDetail ? order.safeReasonCode : null;
  if (!latestReasonCode) {
    for (let i = sortedTimeline.length - 1; i >= 0; i--) {
      if (sortedTimeline[i]?.reasonCode) {
        latestReasonCode = sortedTimeline[i].reasonCode;
        break;
      }
    }
  }

  return {
    id: order.id,
    publicCode: order.publicCode,
    storeProductId: isDetail ? order.storeProductId : undefined,
    customerLabel:
      (isDetail ? order.customerDisplay : order.customerDisplay) ??
      `Khách hàng #${order.id.slice(0, 8)}`,
    customerTgId: isDetail ? order.customerIdMasked : undefined,
    productTitle: order.productTitle ?? 'Chưa có tên sản phẩm',
    quantity: order.quantity,
    amountVnd: order.amountVnd,
    status: order.orderState,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    paidAt: order.paidAt ?? null,
    channel: order.channel,
    deliveryChannel: order.deliveryChannel,
    needsAttention: order.needsAttention,
    paymentChannel: {
      TELEGRAM_QR: 'payOS VietQR (Bot)',
      TELEGRAM_STARS: 'Telegram Stars',
      WEBSITE: 'payOS VietQR (Web)',
      UNKNOWN: 'Chưa xác định',
    }[order.channel],
    paymentMode: order.mode,
    paymentStatus: order.paymentStatus,
    purchaseState: order.purchaseStatus === 'PURCHASED' ? 'CONFIRMED' : order.purchaseStatus,
    deliveryState: order.deliveryState,
    refundState: order.refundState,
    deliveredAt: isDetail ? order.deliveredAt : undefined,
    errorReason: latestReasonCode,
    safeReasonCode: latestReasonCode,
    ...(isDetail
      ? {
          paymentId: order.paymentId,
          paymentIntentId: order.paymentIntentId,
          payosOrderCode: order.payosOrderCode,
          safePaymentRef: order.safePaymentRef,
          purchaseInputs: order.purchaseInputs ?? null,
          allowedActions: order.allowedActions,
          timeline: sortedTimeline.map((event) => ({
            id: event.id,
            step: timelineEventLabel(event.kind, event.deliveryChannel, event.nextState),
            time: formatDateTimeVi(event.createdAt),
            status: eventStatusFor(event.kind, event.nextState),
            note: event.reasonCode ? domainReasonLabel(event.reasonCode) : undefined,
            referenceHash: event.referenceHash,
          })),
        }
      : {}),
  };
}

export function paymentView(item: AdminPaymentListItem | AdminPaymentDetail): AdminPayment {
  const isDetail = 'events' in item;
  const sortedEvents = isDetail && Array.isArray(item.events) ? sortByCreatedAsc(item.events) : [];
  const mismatchKinds = new Set([
    'ASSOCIATION_MISMATCH',
    'AMOUNT_MISMATCH',
    'PROVIDER_REVIEW',
    'LATE_OR_CLOSED_PAYMENT',
    'REFERENCE_REUSED',
    'ADDITIONAL_PAYMENT',
    'UNKNOWN_ORDER',
  ]);

  return {
    id: item.id,
    orderId: item.orderId,
    orderCode: item.publicCode,
    customerTg: item.customerDisplay ?? null,
    customerIdMasked: item.customerIdMasked ?? null,
    productTitle: item.title,
    quantity: item.quantity,
    amountVnd: item.amountVnd,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    expiresAt: item.expiresAt ?? null,
    paidAt: item.paidAt ?? null,
    payosOrderCode: item.payosOrderCode ?? null,
    payosPaymentLinkId: item.payosPaymentLinkId ?? null,
    safeTransactionRef: item.safeTransactionRef ?? null,
    salesChannel: item.salesChannel,
    signatureVerified: item.signatureVerified ?? null,
    idempotentProcessed: item.idempotentProcessed ?? null,
    reconciliationReason: item.reconciliationReason ?? null,
    complianceStatus: item.policy,
    isTestMode: item.mode === 'TEST',
    refundState: item.refundState,
    needsReview: item.needsReview,
    timeline: sortedEvents.map((event) => ({
      id: event.id,
      step: timelineEventLabel(event.kind),
      time: formatDateTimeVi(event.createdAt),
      status: eventStatusFor(event.kind, event.nextStatus),
      note:
        mismatchKinds.has(event.kind) || event.kind.startsWith('CREATE_FAILURE')
          ? domainReasonLabel(event.kind)
          : undefined,
      referenceHash: event.referenceHash,
    })),
  };
}

export function mapPaymentsSummary(metrics: PaymentMetrics): PaymentsSummary {
  return {
    totalCount: metrics.totalCount,
    pendingCount: metrics.pendingCount,
    paidCount: metrics.paidCount,
    expiredCount: metrics.expiredCount,
    canceledCount: metrics.canceledCount,
    failedCount: metrics.failedCount,
    reviewCount: metrics.reviewCount,
    totalCollectedVnd: metrics.paidAmountVnd,
    pendingAmountVnd: metrics.pendingAmountVnd,
  };
}

export function fulfillmentView(i: FulfillmentView | FulfillmentDetail): FulfillmentUiRow {
  const isDetail = 'events' in i;
  const sortedEvents = isDetail && Array.isArray(i.events) ? sortByCreatedAsc(i.events) : [];
  return {
    id: i.orderId,
    orderId: i.orderId,
    publicCode: i.publicCode,
    salesChannel: i.salesChannel,
    deliveryChannel: i.deliveryChannel,
    deliveryEvidence: i.deliveryEvidence,
    readyToDownload: i.readyToDownload,
    productTitle: i.productTitle,
    customerTg: i.customerDisplay ?? null,
    customerIdMasked: i.customerIdMasked ?? null,
    quantity: i.quantity,
    amountVnd: i.amountVnd ?? null,
    paymentState: i.paymentStatus,
    purchaseState: i.purchaseState === 'PURCHASED' ? 'CONFIRMED' : i.purchaseState === 'NOT_QUEUED' ? 'NOT_STARTED' : i.purchaseState ? i.purchaseState as FulfillmentUiRow['purchaseState'] : [
      'NOT_STARTED',
      'QUEUED',
      'PURCHASING',
      'RECONCILING',
      'PURCHASE_FAILED',
    ].includes(i.purchaseStatus)
      ? (i.purchaseStatus as FulfillmentUiRow['purchaseState'])
      : 'CONFIRMED',
    deliveryState: i.deliveryState
      ? (i.deliveryState === 'NOT_READY' ? 'NOT_STARTED' : i.deliveryState) as FulfillmentUiRow['deliveryState']
      : i.purchaseStatus === 'UNKNOWN' ? 'UNKNOWN' : i.purchaseStatus === 'DELIVERING'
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
    safeReasonMessage:
      i.safeReasonMessage ?? (i.safeReasonCode ? domainReasonLabel(i.safeReasonCode) : null),
    supplierRef: i.supplierOrderRefRedacted,
    purchaseAttemptCount: i.purchaseAttemptCount,
    deliveryAttemptCount: i.deliveryAttemptCount,
    attempts: i.purchaseAttemptCount + i.deliveryAttemptCount,
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
    deliveredAt: i.deliveredAt ?? null,
    refundState: i.refundState,
    reconciliationCaseStatus: i.reconciliationCaseStatus,
    allowedActions: i.allowedActions,
    decisionGuidance: i.decisionGuidance,
    recoveryNotification: isDetail ? (i.recoveryNotification ?? null) : undefined,
    timeline: sortedEvents.map((event) => ({
      id: event.id,
      step: timelineEventLabel(event.kind, event.deliveryChannel, event.nextState),
      time: formatDateTimeVi(event.createdAt),
      status: eventStatusFor(event.kind, event.nextState),
      note: [event.attemptNo != null ? `Lần thử ${event.attemptNo}${event.partNo != null ? ` · Phần ${event.partNo}` : ''}` : '', event.reasonCode ? domainReasonLabel(event.reasonCode) : ''].filter(Boolean).join(' · ') || undefined,
      referenceHash: event.referenceHash,
    })),
  };
}
