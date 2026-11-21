import { verifiedCapturedPaymentSql } from '@sumistore/customer';
import { canRetryDeliverySql, canManualReviewSql } from '@sumistore/fulfillment';

export const resolution =
  'p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status)';
export const resolutionAttentionSql =
  "(o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED')";
export const salesChannelSql = `(COALESCE(o.sales_channel,(SELECT i.sales_channel FROM payment_intents i WHERE i.order_id=o.id AND i.superseded_by IS NULL)))`;
export const refundDispatchConflict = `EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='RUNNING')
 OR EXISTS(SELECT 1 FROM fulfillment_delivery_parts p JOIN fulfillments f ON f.id=p.fulfillment_id
   WHERE f.order_id=o.id AND p.state IN ('SENT','SENDING','SEND_UNKNOWN'))
 OR EXISTS(SELECT 1 FROM delivery_attempts d JOIN fulfillments f ON f.id=d.fulfillment_id WHERE f.order_id=o.id AND d.outcome IN ('SENT','UNCERTAIN'))`;
// A non-delivered order can still own supplier goods or ambiguous escrow.
export const supplierRefundConflict = `EXISTS(SELECT 1 FROM supplier_purchases s WHERE s.order_id=o.id AND s.state <> 'FAILED')
 OR EXISTS(SELECT 1 FROM purchase_attempts a JOIN supplier_purchases s ON s.id=a.supplier_purchase_id WHERE s.order_id=o.id AND a.evidence_ciphertext IS NOT NULL)
 OR EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id)`;
export const select = `SELECT o.id order_id,o.owner_telegram_snapshot,o.public_code,o.product_title_snapshot,o.quantity,o.total_snapshot_vnd,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,GREATEST(o.updated_at,r.updated_at,s.updated_at,n.updated_at) AS last_updated_at,${resolution} AS order_resolution_state,${resolutionAttentionSql} AS needs_attention,
 (CASE WHEN o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' THEN o.created_at + interval '24 hours' END) AS sla_due_at,
 (o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' AND o.created_at + interval '24 hours' < now()) AS sla_overdue,
 (${refundDispatchConflict}) AS refund_dispatch_conflict,
 (${supplierRefundConflict}) AS supplier_refund_conflict,
 r.id refund_request_id,r.status refund_status,r.amount_vnd refund_amount_vnd,r.rejection_reason refund_rejection_reason,r.manual_refund_amount_vnd,r.created_at refund_created_at,r.updated_at refund_updated_at,r.revision,
 pay.amount_vnd AS captured_amount_vnd,pay.currency AS captured_currency,
 s.state AS supplier_state,s.attempt_count AS purchase_attempt_count,
 sp.availability_status AS stock_status,sp.availability_checked_at AS stock_checked_at,sp.availability_source AS stock_source,
 n.event AS notice_event,n.state AS notice_state,n.updated_at AS notice_updated_at,
 ${canRetryDeliverySql('o', 's')} AS can_retry_delivery,
 ${canManualReviewSql('o', 'rc')} AS can_manual_review
 FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id
 LEFT JOIN supplier_purchases s ON s.order_id=o.id
 LEFT JOIN reconciliation_cases rc ON rc.order_id=o.id
 LEFT JOIN store_products product ON product.id=o.store_product_id
 LEFT JOIN supplier_products sp ON sp.supplier='SUMISTORE'
   AND ((o.supplier_product_snapshot IS NOT NULL AND sp.supplier_product_id=o.supplier_product_snapshot)
     OR (o.supplier_product_snapshot IS NULL AND sp.id=product.supplier_product_id))
 LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true
 LEFT JOIN LATERAL (SELECT notice.event,notice.state,
   GREATEST(notice.created_at,notice.sent_at,notice.dispatch_started_at) AS updated_at
   FROM recovery_notifications notice WHERE notice.order_id=o.id
   ORDER BY notice.created_at DESC,notice.id DESC LIMIT 1) n ON true`;
