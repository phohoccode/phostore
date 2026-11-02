BEGIN;
-- P05 is additive. Existing P01-P04 rows remain valid and live purchase stays blocked.
ALTER TABLE payment_event_inbox ADD COLUMN signature_verified boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN supplier_product_snapshot text CHECK(supplier_product_snapshot IS NULL OR supplier_product_snapshot ~ '^[A-Za-z0-9_-]{1,200}$');
CREATE FUNCTION guard_p05_supplier_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.supplier_product_snapshot IS DISTINCT FROM NEW.supplier_product_snapshot THEN RAISE EXCEPTION 'SUPPLIER_SNAPSHOT_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER orders_p05_supplier_guard BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION guard_p05_supplier_snapshot();
-- Explicit test-harness authorization; never created by an env flag or admin endpoint.
CREATE TABLE synthetic_purchase_authorizations (
 order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
 fixture_tag text NOT NULL CHECK(fixture_tag='P05_SYNTHETIC_V1'),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE supplier_purchases
  ADD COLUMN mode text CHECK(mode='TEST'),
  ADD COLUMN started_at timestamptz,
  ADD COLUMN finished_at timestamptz,
  ADD COLUMN product_title_snapshot text,
  ADD COLUMN unit_price_snapshot_vnd bigint CHECK(unit_price_snapshot_vnd IS NULL OR (unit_price_snapshot_vnd>0 AND unit_price_snapshot_vnd<=9007199254740991)),
  ADD COLUMN total_estimate_vnd bigint CHECK(total_estimate_vnd IS NULL OR (total_estimate_vnd>0 AND total_estimate_vnd<=9007199254740991)),
  ADD COLUMN customer_owner_snapshot text CHECK(customer_owner_snapshot IS NULL OR customer_owner_snapshot ~ '^[0-9]{1,30}$'),
  ADD COLUMN attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count>=0 AND attempt_count<=100),
  ADD COLUMN lease_generation bigint NOT NULL DEFAULT 0 CHECK(lease_generation>=0),
  ADD COLUMN lease_token uuid,
  ADD COLUMN lease_expires_at timestamptz;
ALTER TABLE supplier_purchases ADD CONSTRAINT p05_purchase_snapshot_complete CHECK(mode IS NULL OR (
 product_title_snapshot IS NOT NULL AND length(product_title_snapshot)>0
 AND unit_price_snapshot_vnd IS NOT NULL AND total_estimate_vnd IS NOT NULL
 AND total_estimate_vnd=unit_price_snapshot_vnd::numeric*quantity
 AND customer_owner_snapshot IS NOT NULL AND quantity BETWEEN 1 AND 100
 AND supplier_product_id ~ '^[A-Za-z0-9_-]{1,200}$'
 AND partner_ref ~ '^[A-Za-z0-9_-]{1,100}$'));
CREATE FUNCTION guard_p05_purchase() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.mode IS NOT NULL AND ROW(NEW.order_id,NEW.partner_ref,NEW.supplier_product_id,NEW.quantity,NEW.product_title_snapshot,NEW.unit_price_snapshot_vnd,NEW.total_estimate_vnd,NEW.customer_owner_snapshot,NEW.mode)
 IS DISTINCT FROM ROW(OLD.order_id,OLD.partner_ref,OLD.supplier_product_id,OLD.quantity,OLD.product_title_snapshot,OLD.unit_price_snapshot_vnd,OLD.total_estimate_vnd,OLD.customer_owner_snapshot,OLD.mode)
 THEN RAISE EXCEPTION 'PURCHASE_SNAPSHOT_IMMUTABLE'; END IF;
 IF OLD.mode IS NOT NULL AND NEW.state<>OLD.state AND NOT (
 (OLD.state='QUEUED' AND NEW.state='PURCHASING') OR
 (OLD.state='PURCHASING' AND NEW.state IN ('PURCHASED','FAILED','RECONCILING')) OR
 (OLD.state='RECONCILING' AND NEW.state IN ('PURCHASED','FAILED')))
 THEN RAISE EXCEPTION 'ILLEGAL_SUPPLIER_TRANSITION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER supplier_purchases_p05_guard BEFORE UPDATE ON supplier_purchases FOR EACH ROW EXECUTE FUNCTION guard_p05_purchase();
ALTER TABLE purchase_attempts
  ADD COLUMN dispatch_started_at timestamptz,
  ADD COLUMN request_fingerprint text,
  ADD COLUMN http_status integer CHECK(http_status IS NULL OR (http_status>=100 AND http_status<=599)),
  ADD COLUMN normalized_outcome text CHECK(normalized_outcome IS NULL OR normalized_outcome IN ('CONFIRMED','DEFINITIVE_FAILURE','AMBIGUOUS','PENDING'));
ALTER TABLE fulfillments
  ADD COLUMN owner_telegram_snapshot text CHECK(owner_telegram_snapshot IS NULL OR owner_telegram_snapshot ~ '^[0-9]{1,30}$'),
  ADD COLUMN supplier_order_code_private text;
ALTER TABLE fulfillments ADD CONSTRAINT p05_fulfillment_sealed CHECK(owner_telegram_snapshot IS NULL OR (
 ciphertext IS NOT NULL AND octet_length(ciphertext)>0 AND nonce IS NOT NULL AND octet_length(nonce)=12
 AND auth_tag IS NOT NULL AND octet_length(auth_tag)=16 AND key_version IS NOT NULL AND key_version ~ '^[A-Za-z0-9_-]{1,64}$'
 AND supplier_order_code_private IS NOT NULL));
CREATE FUNCTION guard_p05_fulfillment_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.owner_telegram_snapshot IS NOT NULL AND ROW(NEW.order_id,NEW.owner_telegram_snapshot,NEW.supplier_order_code_private,NEW.delivery_id)
 IS DISTINCT FROM ROW(OLD.order_id,OLD.owner_telegram_snapshot,OLD.supplier_order_code_private,OLD.delivery_id)
 THEN RAISE EXCEPTION 'FULFILLMENT_IDENTITY_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fulfillments_p05_guard BEFORE UPDATE ON fulfillments FOR EACH ROW EXECUTE FUNCTION guard_p05_fulfillment_identity();

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_fulfillment_state_check;
ALTER TABLE orders ADD CONSTRAINT orders_fulfillment_state_check
  CHECK (fulfillment_state IN ('NOT_READY','DELIVERING','DELIVERED','DELIVERY_FAILED','DELIVERY_UNCERTAIN'));
ALTER TABLE delivery_attempts DROP CONSTRAINT IF EXISTS delivery_attempts_outcome_check;
ALTER TABLE delivery_attempts ADD CONSTRAINT delivery_attempts_outcome_check
  CHECK (outcome IN ('STARTED','SENT','FAILED','UNCERTAIN'));
ALTER TABLE delivery_attempts ADD COLUMN dispatch_started_at timestamptz;

CREATE OR REPLACE FUNCTION guard_order_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.sale_price_snapshot_vnd <> OLD.sale_price_snapshot_vnd OR NEW.quantity <> OLD.quantity OR NEW.cost_price_snapshot_vnd IS DISTINCT FROM OLD.cost_price_snapshot_vnd THEN RAISE EXCEPTION 'ORDER_SNAPSHOT_IMMUTABLE'; END IF;
 IF NEW.payment_state <> OLD.payment_state AND NOT (
  (OLD.payment_state='PENDING_PAYMENT' AND NEW.payment_state IN ('PAID','PAYMENT_EXPIRED','PAYMENT_MISMATCH','PAYMENT_RECONCILING')) OR
  (OLD.payment_state IN ('PAYMENT_EXPIRED','PAYMENT_MISMATCH') AND NEW.payment_state='PAYMENT_RECONCILING') OR
  (OLD.payment_state='PAYMENT_RECONCILING' AND NEW.payment_state IN ('PAID','PAYMENT_EXPIRED','PAYMENT_MISMATCH'))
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

CREATE TABLE purchase_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
 supplier_purchase_id uuid REFERENCES supplier_purchases(id) ON DELETE RESTRICT,
 event_key text NOT NULL UNIQUE,
 kind text NOT NULL CHECK(kind ~ '^[A-Z0-9_]{1,64}$'),
 previous_state text,
 next_state text,
 reason_code text CHECK(reason_code IS NULL OR reason_code ~ '^[A-Z0-9_]{1,64}$'),
 reference_hash text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION guard_purchase_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'PURCHASE_AUDIT_APPEND_ONLY'; END $$;
CREATE TRIGGER purchase_events_append_only BEFORE UPDATE OR DELETE ON purchase_events FOR EACH ROW EXECUTE FUNCTION guard_purchase_events_append_only();

CREATE TABLE reconciliation_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
 supplier_purchase_id uuid REFERENCES supplier_purchases(id) ON DELETE RESTRICT,
 reason_code text NOT NULL CHECK(reason_code ~ '^[A-Z0-9_]{1,64}$'),
 evidence_hash text,
 status text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
 action_audit jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER reconciliation_cases_updated_at BEFORE UPDATE ON reconciliation_cases FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX purchase_events_order_idx ON purchase_events(order_id,created_at,id);
CREATE INDEX supplier_purchases_state_idx ON supplier_purchases(state,updated_at,id);
CREATE INDEX delivery_attempts_fulfillment_idx ON delivery_attempts(fulfillment_id,attempt_no);
CREATE INDEX reconciliation_cases_status_idx ON reconciliation_cases(status,updated_at,id);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['purchase_events','reconciliation_cases','synthetic_purchase_authorizations'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
REVOKE ALL ON purchase_events,reconciliation_cases FROM PUBLIC;
COMMIT;
