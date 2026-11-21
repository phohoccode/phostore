import type { Pool } from 'pg';
import {
  OrderResolutionError,
  type TrustedRefundVerifier,
  type TrustedRefundVerification,
} from './types.js';
import {
  refundPreflight,
  lockRefund,
  capturedPayment,
  dispatchConflict,
  supplierConflict,
} from './refund-store.js';
import { persistVerifiedRefund } from './refund-ledger.js';
import { refundTransaction } from './transaction.js';

/**
 * External verification runs before acquiring a transaction/client. The final
 * write must re-read revision, signed capture, evidence and conflicts under lock.
 */
export async function recordVerifiedRefund(
  pool: Pool,
  verifier: TrustedRefundVerifier | undefined,
  orderId: string,
  subject: string,
  revision: number,
) {
  if (!verifier) throw new OrderResolutionError('REFUND_NOT_VERIFIED', 422);
  const preflight = await refundPreflight(pool, orderId);
  if (!Number.isSafeInteger(revision) || revision !== Number(preflight.revision))
    throw new OrderResolutionError('REVISION_CONFLICT');
  if (preflight.status !== 'PENDING_CONFIRMATION' || preflight.refund_state !== 'REFUND_PENDING')
    throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
  if (preflight.payment_state !== 'PAID' || preflight.fulfillment_state === 'DELIVERED')
    throw new OrderResolutionError('REFUND_NOT_ELIGIBLE');
  const reference = String(preflight.evidence_reference ?? '');
  const hash = String(preflight.evidence_hash ?? '').toLowerCase();
  const capturedAmount = Number(preflight.captured_amount_vnd);
  if (
    !reference ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    !Number.isSafeInteger(capturedAmount) ||
    preflight.captured_currency !== 'VND' ||
    capturedAmount !== Number(preflight.amount_vnd)
  )
    throw new OrderResolutionError('REFUND_NOT_VERIFIED', 422);
  let verified: TrustedRefundVerification | null;
  try {
    verified = await verifier({
      orderId,
      amountVnd: capturedAmount,
      currency: 'VND',
      reference,
      hash,
    });
  } catch {
    throw new OrderResolutionError('REFUND_VERIFICATION_FAILED', 502);
  }
  if (
    !verified ||
    verified.currency !== 'VND' ||
    verified.amountVnd !== capturedAmount ||
    verified.reference !== reference ||
    verified.hash.toLowerCase() !== hash ||
    !/^[^\r\n]{1,128}$/.test(verified.verifiedBy)
  )
    throw new OrderResolutionError('REFUND_NOT_VERIFIED', 422);
  const verifiedAt = new Date(verified.verifiedAt);
  if (!Number.isFinite(verifiedAt.getTime()))
    throw new OrderResolutionError('REFUND_NOT_VERIFIED', 422);

  await refundTransaction(pool, async (client) => {
    const row = await lockRefund(client, orderId);
    if (Number(row.revision) !== revision) throw new OrderResolutionError('REVISION_CONFLICT');
    if (row.status !== 'PENDING_CONFIRMATION' || row.refund_state !== 'REFUND_PENDING')
      throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
    if (row.payment_state !== 'PAID' || row.fulfillment_state === 'DELIVERED')
      throw new OrderResolutionError('REFUND_OUTCOME_UNCERTAIN');
    const captured = await capturedPayment(client, orderId);
    if (
      !captured ||
      captured.currency !== 'VND' ||
      Number(captured.amount_vnd) !== capturedAmount ||
      Number(row.amount_vnd) !== capturedAmount ||
      row.evidence_reference !== reference ||
      String(row.evidence_hash).toLowerCase() !== hash
    )
      throw new OrderResolutionError('PAYMENT_CAPTURE_NOT_VERIFIED');
    if (await dispatchConflict(client, orderId))
      throw new OrderResolutionError('REFUND_DELIVERY_CONFLICT');
    const supplier = await supplierConflict(client, orderId);
    if (['PURCHASING', 'RECONCILING', 'PURCHASED'].includes(row.purchase_state) || supplier)
      throw new OrderResolutionError('REFUND_SUPPLIER_UNCERTAIN');
    await persistVerifiedRefund(client, row, subject, verified, verifiedAt, hash);
  });
}
