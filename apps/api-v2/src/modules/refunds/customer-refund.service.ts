import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { PaymentWriteDatabaseService } from '../../common/database/payment-write-database.service.js';
import { CustomerV2Error, FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { checkoutSubject, customerId, type CheckoutCustomer } from '../checkout/checkout.model.js';
import { requirePaid } from '../fulfillment/fulfillment-eligibility.js';
import { idParam } from '../orders/order-read.model.js';

export const verifiedCapturedPaymentSql = `SELECT p.amount_vnd,p.currency FROM payment_intents i
  JOIN payments p ON p.id=i.payment_id AND p.order_id=i.order_id
  JOIN payment_event_inbox e ON e.event_key=p.provider_event_id
  JOIN payment_events a ON a.intent_id=i.id AND a.event_key=e.event_key AND a.kind='WEBHOOK_PAID'
  WHERE i.order_id=o.id AND i.status='PAID' AND p.status='PAID' AND p.currency='VND'
    AND p.amount_vnd=o.total_snapshot_vnd AND i.mode=o.payment_mode
    AND e.source='WEBHOOK' AND e.signature_verified AND e.result='PAID' AND e.processed_at IS NOT NULL
    AND e.remote_status='PAID' AND e.currency='VND' AND e.amount=p.amount_vnd
    AND e.reference=p.provider_transaction_id AND e.link_id=p.payos_payment_link_id
    AND e.order_code=i.order_code AND e.mode=i.mode
    AND a.reference_hash=encode(sha256(convert_to(p.provider_transaction_id,'UTF8')),'hex')
  ORDER BY p.updated_at DESC,p.id DESC LIMIT 1`;

@Injectable()
export class CustomerRefundService {
  constructor(
    @Inject(AdminWriteDatabaseService) private readonly writer: AdminWriteDatabaseService,
    @Inject(PaymentWriteDatabaseService) private readonly paymentWriter: PaymentWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  async request(orderId: string, subject: CheckoutCustomer) {
    if (!this.config.API_V2_CUSTOMER_REFUNDS_ENABLED)
      throw new CustomerV2Error('REFUND_V1_OWNER_ACTIVE');
    if (this.config.API_V2_PAYMENT_ENABLED) {
      const request = await this.requestV2(orderId, subject);
      if (request) return request;
    }
    return this.requestV1(orderId, subject);
  }

  private requestV2(orderId: string, subject: CheckoutCustomer) {
    const uuid = idParam.safeParse({ id: orderId }).success ? orderId : null;
    return this.paymentWriter.transaction(async (db) => {
      const owner = await customerId(db, subject);
      const payment = (
        await db.query<{
          id: string; amount_vnd: string; status: string;
          needs_review: boolean; order_code: string;
        }>(
          `SELECT p.id,p.amount_vnd,p.status,p.needs_review,p.order_code
           FROM api_v2_payments p JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id
           WHERE (p.id=$1::uuid OR p.checkout_intent_id=$1::uuid OR 'V2-'||p.order_code=$4::text)
             AND p.customer_id=$2
             AND ($3::text IS NULL OR (q.owner_telegram_snapshot=$3 AND EXISTS(
               SELECT 1 FROM customers c WHERE c.id=p.customer_id AND c.telegram_user_id=$3)))
           ORDER BY (p.id=$1::uuid) DESC NULLS LAST,p.id LIMIT 1 FOR UPDATE OF p`,
          [uuid, owner, typeof subject === 'string' ? null : subject.subject, orderId],
        )
      ).rows[0];
      if (!payment) return null;
      if (payment.status !== 'PAID' || payment.needs_review)
        throw new CustomerV2Error('REFUND_NOT_ELIGIBLE');
      const existing = (await db.query<{ status: string }>(
        'SELECT status FROM api_v2_refund_requests WHERE payment_id=$1',
        [payment.id],
      )).rows[0];
      if (existing)
        return {
          publicCode: `V2-${payment.order_code}`,
          resolutionState: existing.status === 'REJECTED' ? 'NEEDS_REVIEW'
            : existing.status === 'REFUNDED' ? 'REFUNDED' : `REFUND_${existing.status}`,
          refundStatus: existing.status,
        };
      try {
        await requirePaid(db, payment.id, owner);
      } catch (error) {
        if (error instanceof FulfillmentV2Error)
          throw new CustomerV2Error('PAYMENT_CAPTURE_NOT_VERIFIED');
        throw error;
      }
      const request = (await db.query<{ id: string }>(
        `INSERT INTO api_v2_refund_requests(payment_id,customer_id,amount_vnd)
         VALUES($1,$2,$3) RETURNING id`,
        [payment.id, owner, payment.amount_vnd],
      )).rows[0]!;
      await db.query(
        `INSERT INTO api_v2_refund_events(refund_request_id,payment_id,action,actor_subject)
         VALUES($1,$2,'REQUESTED',$3)`,
        [request.id, payment.id, checkoutSubject(subject)],
      );
      await db.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('API_V2_REFUND_REQUESTED','api_v2_refund_request',$1,$2,'{"source":"api-v2"}'::jsonb)`,
        [request.id, checkoutSubject(subject)],
      );
      return {
        publicCode: `V2-${payment.order_code}`,
        resolutionState: 'REFUND_REQUESTED',
        refundStatus: 'REQUESTED',
      };
    });
  }

  private requestV1(orderId: string, subject: CheckoutCustomer) {
    const uuid = idParam.safeParse({ id: orderId }).success ? orderId : null;
    return this.writer.transaction(async (db) => {
      const telegram = typeof subject === 'string' ? null : subject.subject;
      const actor = checkoutSubject(subject);
      const identity = (
        await db.query<{ customer_id: string }>(
          `SELECT customer_id FROM customer_identities
           WHERE provider=$1 AND provider_subject=$2 AND verified_at IS NOT NULL`,
          [telegram === null ? 'SUPABASE' : 'TELEGRAM_BOT', telegram ?? subject],
        )
      ).rows[0];
      if (!identity) throw new NotFoundException();
      const order = (
        await db.query<{
          id: string;
          public_code: string;
          payment_state: string;
          fulfillment_state: string;
          refund_state: string;
          total_snapshot_vnd: string | number;
          owner_telegram_snapshot: string;
        }>(
          `SELECT o.id,o.public_code,o.payment_state,o.fulfillment_state,o.refund_state,
             o.total_snapshot_vnd,o.owner_telegram_snapshot
           FROM orders o WHERE (o.id=$1::uuid OR o.public_code=$4::text) AND o.customer_id=$2::uuid
             AND ($3::text IS NULL OR (o.owner_telegram_snapshot=$3 AND EXISTS(
               SELECT 1 FROM customers c WHERE c.id=o.customer_id AND c.telegram_user_id=$3
             ))) ORDER BY (o.id=$1::uuid) DESC NULLS LAST,o.id LIMIT 1 FOR UPDATE`,
          [uuid, identity.customer_id, telegram, orderId],
        )
      ).rows[0];
      if (!order) throw new NotFoundException();
      const existing = (
        await db.query<{ status: string; resolution: string }>(
          `SELECT r.status,p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status) AS resolution
           FROM refund_requests r JOIN orders o ON o.id=r.order_id WHERE r.order_id=$1::uuid`,
          [order.id],
        )
      ).rows[0];
      if (existing)
        return {
          publicCode: order.public_code,
          resolutionState: existing.resolution,
          refundStatus: existing.status,
        };
      if (
        order.payment_state !== 'PAID' ||
        order.fulfillment_state === 'DELIVERED' ||
        order.refund_state !== 'NONE'
      )
        throw new CustomerV2Error('REFUND_NOT_ELIGIBLE');
      const captured = (
        await db.query<{ amount_vnd: string | number }>(
          `SELECT pay.amount_vnd FROM orders o JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true WHERE o.id=$1`,
          [order.id],
        )
      ).rows[0];
      if (!captured || String(captured.amount_vnd) !== String(order.total_snapshot_vnd))
        throw new CustomerV2Error('PAYMENT_CAPTURE_NOT_VERIFIED');
      const request = (
        await db.query<{ id: string }>(
          `INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd)
           VALUES($1,$2,$3) RETURNING id`,
          [order.id, order.owner_telegram_snapshot, captured.amount_vnd],
        )
      ).rows[0]!;
      await db.query("UPDATE orders SET order_resolution_state='REFUND_REQUESTED' WHERE id=$1", [
        order.id,
      ]);
      await db.query(
        `INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject)
         VALUES($1,$2,'REQUESTED',$3)`,
        [request.id, order.id, actor],
      );
      await db.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('P17_REFUND_REQUESTED','refund_request',$1,$2,'{}'::jsonb)`,
        [request.id, actor],
      );
      await db.query(
        `INSERT INTO recovery_notifications(order_id,event,reason_code)
         VALUES($1,'P17_REFUND_REQUESTED','REFUND_REQUESTED')
         ON CONFLICT(order_id,event) DO NOTHING`,
        [order.id],
      );
      return {
        publicCode: order.public_code,
        resolutionState: 'REFUND_REQUESTED',
        refundStatus: 'REQUESTED',
      };
    });
  }
}
