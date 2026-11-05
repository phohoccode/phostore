import type { AdminOrderDto, AdminOrderDetail } from '@sumistore/contracts';
import type { AdminOrder } from '@/types/dashboard-view';
import { formatDateTimeVi } from './formatters';

export function orderView(order: AdminOrderDto | AdminOrderDetail): AdminOrder {
  return {
    id: order.id,
    publicCode: order.publicCode,
    customerLabel: 'Khách hàng',
    productTitle: order.productTitle ?? 'Chưa có tên sản phẩm',
    quantity: order.quantity,
    amountVnd: order.amountVnd,
    status: order.orderState,
    createdAt: order.createdAt,
    paymentChannel: { TELEGRAM_QR: 'payOS VietQR', TELEGRAM_STARS: 'Telegram Stars', WEBSITE: 'Website', UNKNOWN: 'Chưa xác định' }[order.channel],
    paymentMode: order.mode,
    paymentStatus: order.paymentStatus,
    purchaseState: order.purchaseStatus === 'PURCHASED' ? 'CONFIRMED' : order.purchaseStatus,
    deliveryState: order.deliveryState,
    ...('timeline' in order ? {
      paymentId: order.paymentId ?? undefined,
      timeline: order.timeline.map(event => ({
        step: event.kind.startsWith('DELIVERY') ? 'Cập nhật giao hàng' : event.kind.startsWith('WEBHOOK') ? 'Cập nhật thanh toán' : 'Cập nhật xử lý đơn',
        time: formatDateTimeVi(event.createdAt),
        status: /FAILED|REVIEW|UNCERTAIN/.test(event.nextState ?? event.kind) ? 'failed' as const : 'completed' as const,
      })),
    } : {}),
  };
}
