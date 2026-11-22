import { historicalArtifactSql, verifiedDeliverySql } from './order-delivery.sql.js';
import { telegramDeliveryStateSql } from '../fulfillment/telegram-delivery.sql.js';
import { nativeCaptureSql } from '../payments/payment.model.js';
import { verifiedCapturedPaymentSql } from '../refunds/customer-refund.service.js';

const payment = `CASE WHEN i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING','PAID','EXPIRED','CANCELED','PAYMENT_REVIEW','FAILED')
  THEN CASE WHEN i.status='PENDING' AND i.cancellation_state<>'NONE' THEN 'CANCEL_PENDING' ELSE i.status END
  WHEN o.payment_state='PENDING_PAYMENT' THEN 'PENDING'
  WHEN o.payment_state='PAID' THEN 'PAID' WHEN o.payment_state='PAYMENT_EXPIRED' THEN 'EXPIRED'
  WHEN o.payment_state='PAYMENT_CANCELED' THEN 'CANCELED' WHEN o.payment_state='PAYMENT_CANCELING' THEN 'CANCEL_PENDING'
  WHEN o.payment_state IN ('PAYMENT_MISMATCH','PAYMENT_RECONCILING') THEN 'PAYMENT_REVIEW' ELSE 'UNKNOWN' END`;

const canRetryDelivery = `(o.payment_state='PAID' AND s.state='PURCHASED' AND o.fulfillment_state='DELIVERY_FAILED' AND o.refund_state='NONE'
  AND EXISTS(SELECT 1 FROM worker_jobs j JOIN fulfillments f ON f.order_id=j.aggregate_id
    WHERE j.aggregate_id=o.id AND j.kind='DELIVERY' AND j.state='FAILED' AND j.payload->>'phase'='P08_LIVE'
      AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state='PENDING')
      AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state IN ('SENDING','SEND_UNKNOWN'))
      AND NOT EXISTS(SELECT 1 FROM delivery_attempts a WHERE a.fulfillment_id=f.id AND a.outcome IN ('STARTED','UNCERTAIN'))))`;
const canManualReview = `(o.payment_mode='LIVE' AND o.fulfillment_state<>'DELIVERED'
  AND EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind IN ('PURCHASE','DELIVERY'))
  AND NOT EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='RUNNING')
  AND (rc.status IS DISTINCT FROM 'OPEN' OR EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='QUEUED')))`;

/** Scoping predicates apply to orders before any status projection or paging. */
export function orderProjection(where: string, nativeWhere?: string) {
  return `WITH observed AS (
    SELECT o.id,o.public_code,o.customer_id,o.quantity,o.created_at,o.updated_at,
      COALESCE(o.product_title_snapshot,sp.display_name) AS product_title,
      COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) AS amount_vnd,
      captured.amount_vnd AS captured_amount_vnd,
      o.purchase_state,o.fulfillment_state,o.refund_state,COALESCE(r.status,'NONE') AS refund_status,(${payment}) AS payment_status,
      o.payment_state,o.payment_state='PAID' AS is_paid,
      CASE WHEN (${payment})='PAID' THEN receipt.received_at END AS paid_at,
      COALESCE(receipt.payos_order_code,i.order_code) AS provider_order_code,
      receipt.payos_payment_link_id AS provider_link_id,
      left(encode(sha256(convert_to(receipt.provider_transaction_id,'UTF8')),'hex'),16) AS safe_payment_ref,
      o.canceled_at,o.cancellation_reason,
      COALESCE(s.last_error_code,rc.reason_code,last_delivery.error_code) AS safe_reason_code,
      ${canRetryDelivery} AS can_retry_delivery,${canManualReview} AS can_manual_review,
      CASE WHEN o.fulfillment_state='DELIVERED' AND (${verifiedDeliverySql}) THEN
        (SELECT max(da.attempted_at) FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id
         WHERE f.order_id=o.id AND da.outcome='SENT') END AS delivered_at,
      o.sale_price_snapshot_vnd AS unit_price_vnd,o.payment_expires_at AS expires_at,
      o.delivery_format,o.delivery_metadata_snapshot,
      COALESCE(o.sales_channel,i.sales_channel,'UNKNOWN') AS channel,COALESCE(i.mode,o.payment_mode,'UNKNOWN') AS mode,
      (${verifiedDeliverySql}) AS delivery_verified,(${historicalArtifactSql}) AS artifact_available,
      COALESCE((SELECT da.channel FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id
        WHERE f.order_id=o.id ORDER BY da.attempted_at DESC,da.attempt_no DESC,da.id DESC LIMIT 1),'UNKNOWN') AS delivery_channel,
      false AS native_order,NULL::uuid AS purchase_id
    FROM orders o LEFT JOIN store_products sp ON sp.id=o.store_product_id
    LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
    LEFT JOIN LATERAL (
      SELECT p.received_at,p.payos_order_code,p.payos_payment_link_id,p.provider_transaction_id
      FROM payments p WHERE p.order_id=o.id ORDER BY p.created_at DESC,p.id DESC LIMIT 1
    ) receipt ON true
    LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) captured ON true
    LEFT JOIN supplier_purchases s ON s.order_id=o.id
    LEFT JOIN refund_requests r ON r.order_id=o.id
    LEFT JOIN reconciliation_cases rc ON rc.order_id=o.id
    LEFT JOIN LATERAL (SELECT da.error_code FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id
      WHERE f.order_id=o.id AND da.outcome IN ('FAILED','UNCERTAIN') AND da.error_code IS NOT NULL
      ORDER BY da.attempted_at DESC,da.attempt_no DESC LIMIT 1) last_delivery ON true
    ${where}
    ${nativeWhere === undefined ? '' : `UNION ALL ${nativeOrderProjection(nativeWhere)}`}
  ), projected AS (
    SELECT *,CASE
      WHEN refund_state IN ('REFUNDED','REFUND_PENDING') THEN refund_state
      WHEN fulfillment_state='DELIVERED' THEN CASE WHEN delivery_verified THEN 'DELIVERED' ELSE 'UNKNOWN' END
      WHEN fulfillment_state IN ('DELIVERING','DELIVERY_FAILED','DELIVERY_UNCERTAIN') THEN fulfillment_state
      WHEN purchase_state IN ('QUEUED','PURCHASING','RECONCILING','PURCHASE_FAILED','PURCHASED') THEN purchase_state
      WHEN payment_status='PENDING' THEN 'PENDING_PAYMENT' ELSE payment_status END AS status,
      CASE WHEN payment_state='PAYMENT_CANCELED' OR (NOT is_paid AND payment_status='CANCELED') THEN 'CANCELED'
        WHEN payment_state='PAYMENT_CANCELING' THEN 'CANCELING'
        WHEN payment_state='PAYMENT_EXPIRED' THEN 'EXPIRED'
        WHEN payment_state NOT IN ('PAID','PENDING_PAYMENT') THEN 'ATTENTION'
        WHEN fulfillment_state='DELIVERED' AND delivery_verified THEN 'DELIVERED'
        WHEN payment_state='PENDING_PAYMENT' THEN 'PENDING_PAYMENT'
        WHEN purchase_state IN ('PURCHASE_FAILED','RECONCILING')
          OR fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN') THEN 'ATTENTION'
        WHEN purchase_state='NOT_QUEUED' THEN 'PAID' ELSE 'PROCESSING' END AS customer_state,
      (payment_status='PAYMENT_REVIEW' OR purchase_state IN ('RECONCILING','PURCHASE_FAILED')
        OR fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN')
        OR (fulfillment_state='DELIVERED' AND NOT delivery_verified) OR refund_state='REFUND_PENDING') AS needs_attention
    FROM observed
  )`;
}

export function nativeOrderProjection(where: string) {
  return `SELECT p.id,'V2-'||p.order_code AS public_code,p.customer_id,c.quantity,p.created_at,
    GREATEST(p.updated_at,s.updated_at,r.updated_at,delivery.updated_at,a.updated_at) AS updated_at,
    c.product_title_snapshot AS product_title,p.amount_vnd,
    CASE WHEN s.state='READY' THEN 'QUEUED' WHEN s.state='DISPATCHING' THEN 'PURCHASING'
      WHEN s.state IN ('PENDING','REVIEW') OR s.needs_review THEN 'RECONCILING'
      WHEN s.state='FAILED' THEN 'PURCHASE_FAILED' WHEN s.state='CONFIRMED' THEN 'PURCHASED'
      ELSE 'NOT_QUEUED' END AS purchase_state,
    CASE WHEN delivery.state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN','DELIVERING') THEN delivery.state
      WHEN a.state='FAILED' THEN 'DELIVERY_FAILED'
      WHEN evidence.available AND (p.mode='TEST' OR a.state='PUBLISHED' OR delivery.state='DELIVERED') THEN 'DELIVERED'
      ELSE 'NOT_READY' END AS fulfillment_state,
    CASE WHEN r.status='REFUNDED' THEN 'REFUNDED'
      WHEN r.status IN ('REQUESTED','REVIEW','PENDING_CONFIRMATION') THEN 'REFUND_PENDING'
      ELSE 'NONE' END AS refund_state,
    COALESCE(r.status,'NONE') AS refund_status,
    CASE WHEN p.needs_review THEN 'PAYMENT_REVIEW'
      WHEN p.status='PAID' THEN 'PAID' WHEN p.cancellation_state='CONFIRMED' THEN 'CANCELED'
      WHEN p.cancellation_state<>'NONE' THEN 'CANCEL_PENDING'
      WHEN p.status='RESERVED' THEN 'CREATE_PENDING' ELSE p.status END AS payment_status,
    CASE WHEN p.status='PAID' THEN 'PAID'
      WHEN p.cancellation_state='CONFIRMED' THEN 'PAYMENT_CANCELED'
      WHEN p.status='PAYMENT_REVIEW' OR p.needs_review THEN 'PAYMENT_RECONCILING'
      WHEN p.cancellation_state='REQUESTED' THEN 'PAYMENT_CANCELING'
      ELSE 'PENDING_PAYMENT' END AS payment_state,p.status='PAID' AS is_paid,
    capture.received_at AS paid_at,capture.amount_vnd AS captured_amount_vnd,p.order_code AS provider_order_code,
    p.provider_link_id,left(encode(sha256(convert_to(capture.receipt_hash,'UTF8')),'hex'),16) AS safe_payment_ref,
    CASE WHEN p.cancellation_state='CONFIRMED' THEN p.updated_at END AS canceled_at,p.cancellation_reason,
    NULL::text AS safe_reason_code,false AS can_retry_delivery,false AS can_manual_review,NULL::timestamptz AS delivered_at,
      c.unit_price_vnd,p.expires_at,'ZIP_V2'::text AS delivery_format,c.delivery_metadata_snapshot,
    channel.value AS channel,p.mode,
    (evidence.available AND (p.mode='TEST' OR a.state IS NOT DISTINCT FROM 'PUBLISHED'
      OR delivery.state IS NOT DISTINCT FROM 'DELIVERED')) AS delivery_verified,
    (evidence.available AND (p.mode='TEST' OR CASE WHEN c.owner_telegram_snapshot IS NULL
      THEN a.state IS NOT DISTINCT FROM 'PUBLISHED'
      ELSE delivery.state IS NOT DISTINCT FROM 'DELIVERED' END)) AS artifact_available,
    CASE WHEN delivery.state='DELIVERED' THEN 'TELEGRAM'
      WHEN evidence.available AND (p.mode='TEST' OR a.state='PUBLISHED')
        AND c.owner_telegram_snapshot IS NULL THEN 'WEBSITE' ELSE 'UNKNOWN' END AS delivery_channel,
    true AS native_order,s.id AS purchase_id
    FROM api_v2_payments p
    JOIN api_v2_checkout_intents c ON c.id=p.checkout_intent_id AND c.customer_id=p.customer_id
    LEFT JOIN ${nativeCaptureSql('p')}
    LEFT JOIN api_v2_supplier_purchases s ON s.payment_id=p.id AND s.customer_id=p.customer_id
    LEFT JOIN api_v2_website_deliveries a ON a.purchase_id=s.id
    LEFT JOIN api_v2_refund_requests r ON r.payment_id=p.id AND r.customer_id=p.customer_id
    CROSS JOIN LATERAL (SELECT CASE WHEN c.owner_telegram_snapshot IS NOT NULL THEN 'TELEGRAM_QR'
      WHEN EXISTS(SELECT 1 FROM api_v2_website_checkout_tokens k WHERE k.payment_id=p.id)
      THEN 'WEBSITE' ELSE 'UNKNOWN' END AS value) channel
    CROSS JOIN LATERAL (SELECT ${telegramDeliveryStateSql} AS state,max(t.updated_at) AS updated_at
      FROM api_v2_telegram_delivery_parts t WHERE t.purchase_id=s.id) delivery
    CROSS JOIN LATERAL (SELECT COALESCE(
      p.status='PAID' AND NOT p.needs_review AND s.state='CONFIRMED' AND NOT s.needs_review
      AND COALESCE(r.status,'NONE') NOT IN ('PENDING_CONFIRMATION','REFUNDED')
      AND EXISTS(SELECT 1 FROM api_v2_delivery_records d WHERE d.purchase_id=s.id
        AND d.state='SEALED' AND d.event_key=s.confirmed_event_key AND d.delivery_count=c.quantity)
      AND EXISTS(SELECT 1 FROM api_v2_payment_runtime_control cfg WHERE cfg.singleton AND cfg.enabled
        AND cfg.owner='API_V2' AND cfg.approval_reference IS NOT NULL
        AND cfg.merchant_fingerprint=p.merchant_fingerprint)
      AND EXISTS(SELECT 1 FROM api_v2_payment_inbox e WHERE e.payment_id=p.id AND e.result='PAID'
        AND e.signature_verified AND e.processed_at IS NOT NULL AND e.receipt_hash=p.receipt_hash
        AND e.merchant_fingerprint=p.merchant_fingerprint AND e.order_code=p.order_code
        AND e.link_id=p.provider_link_id AND e.amount_vnd=p.amount_vnd AND e.currency='VND')
      AND EXISTS(SELECT 1 FROM api_v2_payment_outbox e WHERE e.payment_id=p.id AND e.kind='PAYMENT_CONFIRMED'),
      false) AS available) evidence
    ${where}`;
}

/** Latest 100 events plus a sentinel, without provider text or secret metadata. */
const historicalDeliveryTimelineSql = (orderParam: string) => `SELECT pe.id::text,pe.kind,pe.previous_state,pe.next_state,pe.reason_code,pe.reference_hash,pe.created_at,
    da.channel AS delivery_channel,da.attempt_no,da.delivery_part AS part_no,'PURCHASE_EVENT'::text AS source
  FROM purchase_events pe LEFT JOIN delivery_attempts da ON da.id=pe.delivery_attempt_id
    AND da.fulfillment_id IN (SELECT f.id FROM fulfillments f WHERE f.order_id=pe.order_id)
  WHERE pe.order_id=${orderParam}
  UNION ALL
  SELECT da.id::text,'DELIVERY_'||da.outcome,NULL::text,
    CASE WHEN da.outcome='SENT' THEN 'SENT' WHEN da.outcome='FAILED' THEN 'DELIVERY_FAILED'
      WHEN da.outcome='UNCERTAIN' THEN 'DELIVERY_UNCERTAIN' ELSE 'DELIVERING' END,
    da.error_code,NULL::text,da.attempted_at,da.channel,da.attempt_no,da.delivery_part,'DELIVERY_ATTEMPT'::text
  FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id WHERE f.order_id=${orderParam}`;
export const timelineSql = `WITH events AS (
  (SELECT pe.id::text,pe.kind,pe.previous_status AS previous_state,pe.next_status, NULL::text AS reason_code,pe.reference_hash,pe.created_at,
      NULL::text AS delivery_channel,NULL::int AS attempt_no,NULL::int AS part_no,'PAYMENT'::text AS source
    FROM payment_events pe JOIN payment_intents i ON i.id=pe.intent_id
    WHERE i.order_id=$1)
  UNION ALL ${historicalDeliveryTimelineSql('$1')}
) SELECT id,kind,previous_state,next_state,reason_code,reference_hash,created_at,delivery_channel,attempt_no,part_no,source
  FROM events ORDER BY created_at DESC,id DESC LIMIT 101`;

export const nativeTimelineSql = `WITH events AS (
  (SELECT a.id::text,a.action AS kind,NULL::text AS previous_state,
      CASE WHEN a.action='API_V2_TELEGRAM_DELIVERY' THEN a.metadata->>'state'
           WHEN a.action='API_V2_WEBSITE_DELIVERY_PUBLISHED' THEN 'DELIVERED'
           WHEN a.action='API_V2_WEBSITE_DELIVERY_FAILED' THEN 'DELIVERY_FAILED'
           WHEN a.action='API_V2_PAYMENT_RESERVED' THEN 'CREATE_PENDING'
           WHEN a.action='API_V2_PAYMENT_LINK_CREATED' THEN 'PENDING'
           WHEN a.action='API_V2_PAYMENT_EXPIRED' THEN 'PAYMENT_REVIEW'
           WHEN a.action='API_V2_PAYMENT_CANCEL_REQUESTED' THEN 'CANCEL_PENDING'
           WHEN a.action='API_V2_PURCHASE_RESERVED' THEN 'QUEUED'
           WHEN a.action='API_V2_PURCHASE_DISPATCHED' THEN 'PURCHASING'
           WHEN a.action='API_V2_PURCHASE_CONFIRMED' THEN 'PURCHASED'
           WHEN a.action='API_V2_PURCHASE_FAILED' THEN 'PURCHASE_FAILED'
           WHEN a.action LIKE 'API_V2_PURCHASE_%REVIEW' THEN 'RECONCILING'
           ELSE substring(a.action FROM '(PAID|PENDING|CANCELED|REVIEW|FAILED)$') END AS state,
      COALESCE(a.metadata->>'reasonCode',a.metadata->>'failureCode') AS reason_code,
      a.metadata->>'referenceHash' AS reference_hash,a.created_at,NULL::text AS delivery_channel,
      NULL::int AS attempt_no,NULL::int AS part_no,
      CASE WHEN a.aggregate_type='API_V2_PAYMENT' THEN 'PAYMENT'
           WHEN a.action IN ('API_V2_TELEGRAM_DELIVERY','API_V2_WEBSITE_DELIVERY_PUBLISHED',
             'API_V2_WEBSITE_DELIVERY_FAILED') THEN 'DELIVERY' ELSE 'PURCHASE' END AS source FROM audit_logs a
    WHERE (a.aggregate_type='API_V2_PAYMENT' AND a.aggregate_id=$1) OR
      (a.aggregate_type='API_V2_PURCHASE' AND a.aggregate_id IN (
        SELECT id FROM api_v2_supplier_purchases WHERE payment_id=$1
      ))
    ORDER BY a.created_at DESC,a.id DESC LIMIT 101)
  UNION ALL
  (SELECT id::text,action,NULL::text,action,NULL::text,NULL::text,created_at,NULL::text,NULL::int,NULL::int,'REFUND'::text FROM api_v2_refund_events WHERE payment_id=$1
    ORDER BY created_at DESC,id DESC LIMIT 101)
) SELECT id,kind,previous_state,next_state,reason_code,reference_hash,created_at,delivery_channel,attempt_no,part_no,source
  FROM events ORDER BY created_at DESC,id DESC LIMIT 101`;
