import type { PaymentView } from '@sumistore/contracts';
import type { PaymentRepository } from './payment-repository.js';
export function checkoutResult(
  repo: PaymentRepository,
  view: PaymentView,
  created: boolean,
): PaymentView {
  const checkoutOutcome =
    view.checkoutOutcome ??
    (view.status === 'PENDING'
      ? created
        ? 'PAYOS_LINK_CREATED'
        : 'PAYOS_LINK_REUSED'
      : view.status === 'PAID'
        ? 'VERIFIED_PAYMENT_RECORDED'
        : view.status === 'CREATE_PENDING'
          ? 'LOCAL_INTENT_CREATED'
          : view.status === 'CREATE_UNKNOWN'
            ? 'PAYMENT_UNKNOWN'
            : view.status === 'PAYMENT_REVIEW'
              ? 'RECONCILE_REQUIRED'
              : 'FAILED');
  repo.emitPayos('payment.checkout.completed', {
    operation: 'checkout',
    outcome: checkoutOutcome,
    reconciliationNeeded: ['PAYMENT_UNKNOWN', 'RECONCILE_REQUIRED'].includes(checkoutOutcome),
  });
  return { ...view, checkoutOutcome };
}
