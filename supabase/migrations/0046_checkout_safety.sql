BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE payment_intents ADD COLUMN status_check_after timestamptz;
CREATE INDEX payment_status_check_due_idx ON payment_intents(mode,sales_channel,status_check_after,created_at)
 WHERE status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING');

CREATE TABLE checkout_request_keys (
 request_hash text PRIMARY KEY CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 order_id uuid NOT NULL REFERENCES orders(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX checkout_request_order_idx ON checkout_request_keys(order_id);

-- Supplier snapshots describe remote stock. Holds are separate so a catalog
-- refresh cannot accidentally restore units already promised to another buyer.
CREATE TABLE checkout_stock_reservations (
 order_id uuid PRIMARY KEY REFERENCES orders(id),
 supplier_product_id uuid NOT NULL REFERENCES supplier_products(id),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 state text NOT NULL DEFAULT 'HELD' CHECK(state IN ('HELD','CONSUMED','RELEASED')),
 consumed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX checkout_stock_held_idx ON checkout_stock_reservations(supplier_product_id,state,consumed_at);
INSERT INTO checkout_stock_reservations(order_id,supplier_product_id,quantity)
 SELECT o.id,s.id,o.quantity
 FROM orders o JOIN store_products sp ON sp.id=o.store_product_id
 JOIN supplier_products s ON s.id=sp.supplier_product_id
 JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
 WHERE o.payment_mode='LIVE' AND o.purchase_state NOT IN ('PURCHASED','PURCHASE_FAILED') AND o.refund_state<>'REFUNDED'
 AND i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING','PAYMENT_REVIEW','PAID');

CREATE FUNCTION release_checkout_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.purchase_state='PURCHASED' AND OLD.purchase_state IS DISTINCT FROM NEW.purchase_state THEN
  UPDATE checkout_stock_reservations SET state='CONSUMED',consumed_at=clock_timestamp()
   WHERE order_id=NEW.id AND state='HELD';
 ELSIF NEW.purchase_state='PURCHASE_FAILED' OR NEW.refund_state='REFUNDED' THEN
  UPDATE checkout_stock_reservations SET state='RELEASED' WHERE order_id=NEW.id AND state='HELD';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER checkout_stock_order_state AFTER UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION release_checkout_stock();
CREATE FUNCTION release_checkout_intent_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- A replacement payment attempt retains the original order's hold.
 IF NEW.status IN ('EXPIRED','CANCELED','FAILED') AND NEW.superseded_by IS NULL THEN
  UPDATE checkout_stock_reservations SET state='RELEASED' WHERE order_id=NEW.order_id AND state='HELD';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER checkout_stock_intent_state AFTER UPDATE ON payment_intents FOR EACH ROW EXECUTE FUNCTION release_checkout_intent_stock();

-- Exceptions to a successful capture need their own lifecycle: never rewrite
-- PAID or enqueue fulfillment a second time merely to surface an extra receipt.
CREATE TABLE payment_receipt_reviews (
 event_key text PRIMARY KEY REFERENCES payment_event_inbox(event_key),
 intent_id uuid NOT NULL REFERENCES payment_intents(id),
 reason text NOT NULL,
 resolved_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_receipt_reviews_open_idx ON payment_receipt_reviews(intent_id) WHERE resolved_at IS NULL;
INSERT INTO payment_receipt_reviews(event_key,intent_id,reason)
 SELECT e.event_key,e.intent_id,e.result FROM payment_event_inbox e
 JOIN payment_intents i ON i.id=e.intent_id
 WHERE i.status='PAID' AND e.result IN ('ADDITIONAL_PAYMENT','REFERENCE_REUSED','AMOUNT_MISMATCH','ASSOCIATION_MISMATCH','PROVIDER_REVIEW');

CREATE TABLE payment_webhook_rate_limits (
 bucket_start timestamptz NOT NULL, client_ip text NOT NULL CHECK(length(client_ip) BETWEEN 1 AND 128),
 request_count integer NOT NULL CHECK(request_count>0), PRIMARY KEY(bucket_start,client_ip)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['checkout_request_keys','checkout_stock_reservations','payment_receipt_reviews','payment_webhook_rate_limits'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
COMMIT;
