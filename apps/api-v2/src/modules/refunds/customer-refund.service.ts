import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { CustomerV2Error } from '../../common/filters/http-errors.js';

const verifiedCapturedPaymentSql = `SELECT p.amount_vnd FROM payment_intents i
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
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  request(orderId: string, subject: string) {
    if (!this.config.API_V2_CUSTOMER_REFUNDS_ENABLED)
      throw new CustomerV2Error('REFUND_V1_OWNER_ACTIVE');
    return this.writer.transaction(async (db) => {
      const identity = (
        await db.query<{ customer_id: string }>(
          `SELECT customer_id FROM customer_identities
           WHERE provider='SUPABASE' AND provider_subject=$1 AND verified_at IS NOT NULL`,
          [subject],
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
           FROM orders o WHERE o.id=$1::uuid AND o.customer_id=$2::uuid FOR UPDATE`,
          [orderId, identity.customer_id],
        )
      ).rows[0];
      if (!order) throw new NotFoundException();
      const existing = (
        await db.query<{ status: string; resolution: string }>(
          `SELECT r.status,p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status) AS resolution
           FROM refund_requests r JOIN orders o ON o.id=r.order_id WHERE r.order_id=$1::uuid`,
          [orderId],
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
        [request.id, order.id, subject],
      );
      await db.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('P17_REFUND_REQUESTED','refund_request',$1,$2,'{}'::jsonb)`,
        [request.id, subject],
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
