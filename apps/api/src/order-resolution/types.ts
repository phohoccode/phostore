import type { RefundAdminAction, RefundRequestStatus } from '@sumistore/contracts';

export class OrderResolutionError extends Error {
  constructor(
    readonly code: string,
    readonly status = 409,
  ) {
    super(code);
  }
}
export type TrustedRefundVerification = {
  verifiedBy: string;
  verifiedAt: Date | string;
  amountVnd: number;
  currency: 'VND';
  reference: string;
  hash: string;
};

/**
 * This boundary must be backed by an independently trusted provider/bank
 * source. Operator-entered metadata alone is never a verifier.
 */
export type TrustedRefundVerifier = (input: {
  orderId: string;
  amountVnd: number;
  currency: 'VND';
  reference: string;
  hash: string;
}) => Promise<TrustedRefundVerification | null>;

export type RefundEvidence = { reference: string; hash: string };
export type RecordedRefundAction = Exclude<RefundAdminAction, 'REFUNDED'>;

/** Only fields used by mutations; monetary database values may be numeric strings. */
export type RefundRow = {
  id: string;
  order_id: string;
  revision: number;
  status: RefundRequestStatus;
  amount_vnd: string | number;
  evidence_reference: string | null;
  evidence_hash: string | null;
  manual_refund_amount_vnd: string | number | null;
  payment_state: string;
  purchase_state: string;
  fulfillment_state: string;
  refund_state: string;
};

export type CapturedPayment = { amount_vnd: string | number; currency: string };
export type RefundPreflight = Pick<
  RefundRow,
  | 'id'
  | 'revision'
  | 'status'
  | 'amount_vnd'
  | 'evidence_reference'
  | 'evidence_hash'
  | 'payment_state'
  | 'purchase_state'
  | 'fulfillment_state'
  | 'refund_state'
> & {
  captured_amount_vnd: string | number | null;
  captured_currency: string | null;
};
