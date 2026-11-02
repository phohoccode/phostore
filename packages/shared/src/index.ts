export const ORDER_STATES = [
  'PENDING_PAYMENT',
  'PAID',
  'QUEUED',
  'PURCHASING',
  'RECONCILING',
  'PURCHASE_FAILED',
  'DELIVERING',
  'DELIVERED',
  'DELIVERY_FAILED',
  'REFUND_PENDING',
  'REFUNDED',
] as const;
export const LIVE_WRITE_DISABLED = 'P01_LIVE_WRITES_DISABLED' as const;
export function redactedRequestInfo(requestId: string, method: string, path: string) {
  return { requestId, method, path };
}
