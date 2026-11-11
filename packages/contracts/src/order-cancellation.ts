/** Shared projection policy. The mutation always rechecks these facts under row locks. */
export type CustomerCancellationFacts = {
  payment_state?: string;
  purchase_state?: string;
  fulfillment_state?: string;
  refund_state?: string;
  intent_status?: string;
  provider_status?: string;
  provider_transaction_id?: unknown;
  payos_payment_link_id?: unknown;
  create_outcome?: string;
  cancellation_state?: string;
  cancellation_blocked?: boolean;
  payment_expires_at?: Date | string | null;
};
export function customerCancellationPolicy(
  r: CustomerCancellationFacts,
  now = new Date(),
): 'ALLOW' | 'DENY' | 'RECONCILE' {
  if (
    ['PAID', 'PAYMENT_EXPIRED', 'PAYMENT_CANCELED'].includes(r.payment_state ?? '') ||
    r.purchase_state !== 'NOT_QUEUED' || r.fulfillment_state !== 'NOT_READY' ||
    r.refund_state !== 'NONE' || r.cancellation_blocked !== false ||
    r.provider_transaction_id ||
    ['PAID', 'EXPIRED', 'CANCELED', 'FAILED', 'PAYMENT_REVIEW'].includes(r.intent_status ?? '')
  ) return 'DENY';
  if (
    r.payment_state !== 'PENDING_PAYMENT' || r.intent_status !== 'PENDING' ||
    r.provider_status !== 'PENDING' || !r.payos_payment_link_id ||
    !['LINK_CREATED','LEGACY'].includes(r.create_outcome ?? '') || r.cancellation_state !== 'NONE'
  ) return 'RECONCILE';
  if (!r.payment_expires_at || !(new Date(r.payment_expires_at) > now)) return 'DENY';
  return 'ALLOW';
}
export const canCustomerCancelOrder = (r: CustomerCancellationFacts, now?: Date) =>
  customerCancellationPolicy(r, now) === 'ALLOW';
