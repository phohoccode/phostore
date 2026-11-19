import { requestOrderRefund } from '@sumistore/customer';
import type { Pool } from 'pg';
import type {
  AdminOrderResolutionDto,
  RefundAdminAction,
  RefundAdminActionInput,
} from '@sumistore/contracts';
import {
  OrderResolutionError,
  type TrustedRefundVerifier,
  type TrustedRefundVerification,
  type RefundEvidence,
} from './order-resolution/types.js';
import { safeRefundOperatorText, normalizeRefundEvidence } from './order-resolution/policy.js';
import { OrderResolutionReadModel } from './order-resolution/read-model.js';
import { recordRefundAction } from './order-resolution/refund-actions.js';
import { recordVerifiedRefund } from './order-resolution/refund-verification.js';

export { OrderResolutionError, safeRefundOperatorText };
export type { TrustedRefundVerifier, TrustedRefundVerification, RefundEvidence };

/**
 * Application facade for the order-resolution bounded context.
 *
 * Reads, transition policy, ledger/audit writes and external verification live
 * in separate modules. This class keeps the existing API used by Fastify and
 * tests while making the transaction boundary explicit: only the verifier may
 * perform external I/O, and it runs before the final locked SQL transaction.
 */
export class OrderResolutionService {
  private readonly readModel: OrderResolutionReadModel;
  constructor(
    readonly pool: Pool,
    readonly refundVerifier?: TrustedRefundVerifier,
  ) {
    this.readModel = new OrderResolutionReadModel(pool, Boolean(refundVerifier));
  }

  get(orderId: string, owner?: string): Promise<AdminOrderResolutionDto | null> {
    return this.readModel.get(orderId, owner);
  }

  list(
    status?: string,
    page = 1,
    limit = 25,
    overdue = false,
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN',
  ) {
    return this.readModel.list(status, page, limit, overdue, channel);
  }

  async request(orderId: string, owner: string) {
    const order = await this.get(orderId, owner);
    if (!order) throw new OrderResolutionError('ORDER_NOT_FOUND', 404);
    await requestOrderRefund(this.pool, owner, order.publicCode);
    return this.get(orderId, owner);
  }

  async ownerAction(
    orderId: string,
    action: RefundAdminAction,
    subject: string,
    revision: number,
    evidence?: RefundEvidence,
    input: Partial<RefundAdminActionInput> = {},
  ) {
    const normalizedEvidence = normalizeRefundEvidence(evidence);
    if (action === 'REFUNDED') {
      await recordVerifiedRefund(this.pool, this.refundVerifier, orderId, subject, revision);
    } else {
      await recordRefundAction(
        this.pool,
        orderId,
        action,
        subject,
        revision,
        normalizedEvidence,
        input,
      );
    }
    return this.get(orderId);
  }
}
