BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Customer cancellation is a distinct payment outcome. Existing rows keep their
-- state; only a locked, confirmed pending intent may enter this path.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_state_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_state_check CHECK
  (payment_state IN ('PENDING_PAYMENT','PAYMENT_CANCELING','PAYMENT_CANCELED','PAID','PAYMENT_EXPIRED','PAYMENT_MISMATCH','PAYMENT_RECONCILING'));
ALTER TABLE orders ADD COLUMN canceled_at timestamptz;
ALTER TABLE orders ADD COLUMN cancellation_reason text CHECK(cancellation_reason IN ('CUSTOMER_REQUEST','PROVIDER_CANCELED'));
ALTER TABLE orders ADD CONSTRAINT orders_canceled_unpaid CHECK(payment_state<>'PAYMENT_CANCELED' OR
 (purchase_state='NOT_QUEUED' AND fulfillment_state='NOT_READY' AND refund_state='NONE' AND canceled_at IS NOT NULL));
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS cancellation_state text NOT NULL DEFAULT 'NONE';
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS cancellation_attempts integer NOT NULL DEFAULT 0 CHECK(cancellation_attempts BETWEEN 0 AND 10);
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS cancellation_lease_until timestamptz;
ALTER TABLE payment_intents ADD COLUMN cancellation_lease_token uuid;
ALTER TABLE payment_intents ADD COLUMN cancellation_requested_at timestamptz;
ALTER TABLE payment_intents DROP CONSTRAINT IF EXISTS payment_intents_cancellation_state_check;
ALTER TABLE payment_intents ADD CONSTRAINT payment_intents_cancellation_state_check CHECK
  (cancellation_state IN ('NONE','PENDING','UNKNOWN','CONFIRMED','REJECTED'));

CREATE OR REPLACE FUNCTION guard_order_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.sale_price_snapshot_vnd <> OLD.sale_price_snapshot_vnd OR NEW.quantity <> OLD.quantity OR NEW.cost_price_snapshot_vnd IS DISTINCT FROM OLD.cost_price_snapshot_vnd THEN RAISE EXCEPTION 'ORDER_SNAPSHOT_IMMUTABLE'; END IF;
 IF NEW.payment_state <> OLD.payment_state AND NOT (
  (OLD.payment_state='PENDING_PAYMENT' AND NEW.payment_state IN ('PAID','PAYMENT_EXPIRED','PAYMENT_CANCELED','PAYMENT_MISMATCH','PAYMENT_RECONCILING','PAYMENT_CANCELING')) OR
  (OLD.payment_state='PAYMENT_CANCELING' AND NEW.payment_state IN ('PAYMENT_CANCELED','PAYMENT_EXPIRED','PAID','PAYMENT_RECONCILING')) OR
  (OLD.payment_state='PAYMENT_CANCELED' AND NEW.payment_state='PAID') OR
  (OLD.payment_state IN ('PAYMENT_EXPIRED','PAYMENT_MISMATCH','PAYMENT_CANCELED') AND NEW.payment_state='PAYMENT_RECONCILING') OR
  (OLD.payment_state='PAYMENT_RECONCILING' AND NEW.payment_state IN ('PAID','PAYMENT_EXPIRED','PAYMENT_MISMATCH','PAYMENT_CANCELED'))
 ) THEN RAISE EXCEPTION 'ILLEGAL_PAYMENT_TRANSITION'; END IF;
 IF NEW.purchase_state <> OLD.purchase_state AND NOT (
  (OLD.purchase_state='NOT_QUEUED' AND NEW.purchase_state='QUEUED' AND NEW.payment_state='PAID') OR
  (OLD.purchase_state='QUEUED' AND NEW.purchase_state='PURCHASING' AND NEW.payment_state='PAID') OR
  (OLD.purchase_state='PURCHASING' AND NEW.purchase_state IN ('RECONCILING','PURCHASE_FAILED','PURCHASED')) OR
  (OLD.purchase_state='RECONCILING' AND NEW.purchase_state IN ('PURCHASED','PURCHASE_FAILED'))
 ) THEN RAISE EXCEPTION 'ILLEGAL_PURCHASE_TRANSITION'; END IF;
 IF NEW.fulfillment_state <> OLD.fulfillment_state AND NOT (
  (OLD.fulfillment_state='NOT_READY' AND NEW.fulfillment_state='DELIVERING' AND NEW.purchase_state='PURCHASED') OR
  (OLD.fulfillment_state='DELIVERING' AND NEW.fulfillment_state IN ('DELIVERED','DELIVERY_FAILED','DELIVERY_UNCERTAIN')) OR
  (OLD.fulfillment_state='DELIVERY_FAILED' AND NEW.fulfillment_state='DELIVERING')
 ) THEN RAISE EXCEPTION 'ILLEGAL_FULFILLMENT_TRANSITION'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_state_guard ON orders;
CREATE TRIGGER orders_state_guard BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION guard_order_transition();

-- A signed, on-time PAID receipt can overtake a customer cancellation. The
-- service verifies signature, binding, amount and unique reference before this
-- transition; payment audit retains the earlier cancellation evidence.
CREATE OR REPLACE FUNCTION guard_intent_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.order_id,NEW.payment_id,NEW.idempotency_key,NEW.callback_token,NEW.product_token,NEW.mode,NEW.created_at,NEW.sales_channel,NEW.payment_provider,NEW.currency,NEW.order_code)
 IS DISTINCT FROM ROW(OLD.order_id,OLD.payment_id,OLD.idempotency_key,OLD.callback_token,OLD.product_token,OLD.mode,OLD.created_at,OLD.sales_channel,OLD.payment_provider,OLD.currency,OLD.order_code)
 THEN RAISE EXCEPTION 'PAYMENT_IDENTITY_IMMUTABLE'; END IF;
 IF NEW.status<>OLD.status AND NOT (
  (OLD.status IN ('CREATE_PENDING','CREATE_UNKNOWN') AND NEW.status IN ('CREATE_UNKNOWN','PENDING','PAID','EXPIRED','CANCELED','PAYMENT_REVIEW','FAILED')) OR
  (OLD.status='PENDING' AND NEW.status IN ('PAID','EXPIRED','CANCELED','PAYMENT_REVIEW')) OR
  (OLD.status IN ('EXPIRED','CANCELED','FAILED') AND NEW.status='PAYMENT_REVIEW') OR
  (OLD.status='CANCELED' AND OLD.cancellation_requested_at IS NOT NULL AND NEW.status='PAID')
 ) THEN RAISE EXCEPTION 'ILLEGAL_INTENT_TRANSITION'; END IF;
 RETURN NEW;
END $$;

CREATE INDEX IF NOT EXISTS payment_cancellation_recovery_idx ON payment_intents(cancellation_state,cancellation_lease_until,updated_at)
 WHERE cancellation_state IN ('PENDING','UNKNOWN');
COMMIT;
