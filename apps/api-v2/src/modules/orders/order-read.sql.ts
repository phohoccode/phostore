import { verifiedDeliverySql } from './order-delivery.sql.js';

const payment = `CASE WHEN i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING','PAID','EXPIRED','CANCELED','PAYMENT_REVIEW','FAILED')
  THEN CASE WHEN i.status='PENDING' AND i.cancellation_state<>'NONE' THEN 'CANCEL_PENDING' ELSE i.status END
  WHEN o.payment_state='PENDING_PAYMENT' THEN 'PENDING'
  WHEN o.payment_state='PAID' THEN 'PAID' WHEN o.payment_state='PAYMENT_EXPIRED' THEN 'EXPIRED'
  WHEN o.payment_state='PAYMENT_CANCELED' THEN 'CANCELED' WHEN o.payment_state='PAYMENT_CANCELING' THEN 'CANCEL_PENDING'
  WHEN o.payment_state IN ('PAYMENT_MISMATCH','PAYMENT_RECONCILING') THEN 'PAYMENT_REVIEW' ELSE 'UNKNOWN' END`;

/** Scoping predicates apply to orders before any status projection or paging. */
export function orderProjection(where: string) {
  return `WITH observed AS (
    SELECT o.id,o.public_code,o.customer_id,o.quantity,o.created_at,o.updated_at,
      COALESCE(o.product_title_snapshot,sp.display_name) AS product_title,
      COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) AS amount_vnd,
      o.purchase_state,o.fulfillment_state,o.refund_state,(${payment}) AS payment_status,
      COALESCE(o.sales_channel,i.sales_channel,'UNKNOWN') AS channel,COALESCE(i.mode,o.payment_mode,'UNKNOWN') AS mode,
      (${verifiedDeliverySql}) AS delivery_verified,
      COALESCE((SELECT da.channel FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id
        WHERE f.order_id=o.id ORDER BY da.attempted_at DESC,da.attempt_no DESC,da.id DESC LIMIT 1),'UNKNOWN') AS delivery_channel
    FROM orders o LEFT JOIN store_products sp ON sp.id=o.store_product_id
    LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL ${where}
  ), projected AS (
    SELECT *,CASE
      WHEN refund_state IN ('REFUNDED','REFUND_PENDING') THEN refund_state
      WHEN fulfillment_state='DELIVERED' THEN CASE WHEN delivery_verified THEN 'DELIVERED' ELSE 'UNKNOWN' END
      WHEN fulfillment_state IN ('DELIVERING','DELIVERY_FAILED','DELIVERY_UNCERTAIN') THEN fulfillment_state
      WHEN purchase_state IN ('QUEUED','PURCHASING','RECONCILING','PURCHASE_FAILED','PURCHASED') THEN purchase_state
      WHEN payment_status='PENDING' THEN 'PENDING_PAYMENT' ELSE payment_status END AS status,
      (payment_status='PAYMENT_REVIEW' OR purchase_state IN ('RECONCILING','PURCHASE_FAILED')
        OR fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN')
        OR (fulfillment_state='DELIVERED' AND NOT delivery_verified) OR refund_state='REFUND_PENDING') AS needs_attention
    FROM observed
  )`;
}

/** Latest 100 events plus a sentinel, without provider text, reasons, refs or metadata. */
export const timelineSql = `WITH events AS (
  (SELECT pe.id::text,'PAYMENT'::text AS source,pe.next_status AS state,pe.created_at
    FROM payment_events pe JOIN payment_intents i ON i.id=pe.intent_id
    WHERE i.order_id=$1 ORDER BY pe.created_at DESC,pe.id DESC LIMIT 101)
  UNION ALL
  (SELECT pe.id::text,'PURCHASE',pe.next_state,pe.created_at FROM purchase_events pe
    WHERE pe.order_id=$1 ORDER BY pe.created_at DESC,pe.id DESC LIMIT 101)
  UNION ALL
  (SELECT da.id::text,'DELIVERY',da.outcome,da.attempted_at FROM delivery_attempts da
    JOIN fulfillments f ON f.id=da.fulfillment_id WHERE f.order_id=$1
    ORDER BY da.attempted_at DESC,da.id DESC LIMIT 101)
) SELECT id,source,state,created_at FROM events ORDER BY created_at DESC,id DESC LIMIT 101`;
