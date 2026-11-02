BEGIN;
-- Additive: all legacy P01-P03 orders keep null P04 fields and existing state guards.
ALTER TABLE orders ADD COLUMN product_title_snapshot text;
ALTER TABLE orders ADD COLUMN product_version_snapshot integer;
ALTER TABLE orders ADD COLUMN effective_sellable_snapshot boolean;
ALTER TABLE orders ADD COLUMN owner_telegram_snapshot text;
ALTER TABLE orders ADD COLUMN total_snapshot_vnd bigint CHECK(total_snapshot_vnd>0 AND total_snapshot_vnd<=9007199254740991);
ALTER TABLE orders ADD COLUMN payment_expires_at timestamptz;
ALTER TABLE orders ADD COLUMN payment_mode text CHECK(payment_mode='TEST');
ALTER TABLE orders ADD COLUMN sales_channel text CHECK(sales_channel='TELEGRAM_QR');
ALTER TABLE orders ADD COLUMN payment_provider text CHECK(payment_provider='PAYOS');
ALTER TABLE orders ADD COLUMN payment_currency text CHECK(payment_currency='VND');
ALTER TABLE orders ADD CONSTRAINT p04_order_complete CHECK(payment_mode IS NULL OR (
 product_title_snapshot IS NOT NULL AND product_version_snapshot IS NOT NULL AND product_version_snapshot>0 AND effective_sellable_snapshot IS NOT NULL AND effective_sellable_snapshot=true
 AND owner_telegram_snapshot IS NOT NULL AND total_snapshot_vnd IS NOT NULL AND total_snapshot_vnd=sale_price_snapshot_vnd::numeric*quantity
 AND payment_expires_at IS NOT NULL AND payment_expires_at>created_at AND sales_channel IS NOT NULL AND sales_channel='TELEGRAM_QR' AND payment_provider IS NOT NULL AND payment_provider='PAYOS' AND payment_currency IS NOT NULL AND payment_currency='VND'));
CREATE FUNCTION guard_p04_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.customer_id,NEW.store_product_id,NEW.product_title_snapshot,NEW.product_version_snapshot,NEW.effective_sellable_snapshot,NEW.owner_telegram_snapshot,NEW.total_snapshot_vnd,NEW.payment_expires_at,NEW.payment_mode,NEW.public_code,NEW.created_at,NEW.sales_channel,NEW.payment_provider,NEW.payment_currency)
 IS DISTINCT FROM ROW(OLD.customer_id,OLD.store_product_id,OLD.product_title_snapshot,OLD.product_version_snapshot,OLD.effective_sellable_snapshot,OLD.owner_telegram_snapshot,OLD.total_snapshot_vnd,OLD.payment_expires_at,OLD.payment_mode,OLD.public_code,OLD.created_at,OLD.sales_channel,OLD.payment_provider,OLD.payment_currency)
 AND OLD.payment_mode IS NOT NULL THEN RAISE EXCEPTION 'P04_SNAPSHOT_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER orders_p04_snapshot_guard BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION guard_p04_snapshot();

CREATE SEQUENCE payos_order_code_seq MINVALUE 1000000000 MAXVALUE 9007199254740991 START 1000000000;
CREATE TABLE payment_intents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL UNIQUE REFERENCES orders(id),
 payment_id uuid NOT NULL UNIQUE REFERENCES payments(id), idempotency_key text NOT NULL UNIQUE,
 callback_token text NOT NULL UNIQUE, product_token text NOT NULL,
 status text NOT NULL DEFAULT 'CREATE_PENDING' CHECK(status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING','PAID','EXPIRED','CANCELED','PAYMENT_REVIEW','FAILED')),
 mode text NOT NULL CHECK(mode='TEST'), qr_payload text, checkout_url text,
 sales_channel text NOT NULL DEFAULT 'TELEGRAM_QR' CHECK(sales_channel='TELEGRAM_QR'),
 payment_provider text NOT NULL DEFAULT 'PAYOS' CHECK(payment_provider='PAYOS'),
 currency text NOT NULL DEFAULT 'VND' CHECK(currency='VND'), order_code bigint NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER payment_intents_updated_at BEFORE UPDATE ON payment_intents FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TABLE payment_event_inbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_key text NOT NULL UNIQUE,
 source text NOT NULL CHECK(source IN ('WEBHOOK','RECONCILE')),
 order_code bigint NOT NULL CHECK(order_code>0), link_id text NOT NULL,
 reference text NOT NULL, amount bigint NOT NULL CHECK(amount>=0 AND amount<=9007199254740991),
 currency text NOT NULL, remote_status text NOT NULL CHECK(remote_status IN ('PAID','PENDING','EXPIRED','CANCELED','PAYMENT_REVIEW')),
 mode text NOT NULL CHECK(mode='TEST'), payment_provider text NOT NULL DEFAULT 'PAYOS' CHECK(payment_provider='PAYOS'),
 received_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz, result text, intent_id uuid REFERENCES payment_intents(id)
);
CREATE INDEX payment_inbox_pending_idx ON payment_event_inbox(received_at,id) WHERE processed_at IS NULL;
CREATE TABLE payment_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), intent_id uuid REFERENCES payment_intents(id),
 event_key text NOT NULL UNIQUE, kind text NOT NULL, previous_status text, next_status text,
 reference_hash text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE payment_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), intent_id uuid NOT NULL REFERENCES payment_intents(id),
 status text NOT NULL, sent_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(intent_id,status)
);
CREATE FUNCTION guard_payment_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'PAYMENT_AUDIT_APPEND_ONLY'; END $$;
CREATE TRIGGER payment_events_append_only BEFORE UPDATE OR DELETE ON payment_events FOR EACH ROW EXECUTE FUNCTION guard_payment_audit();
CREATE FUNCTION guard_intent_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.order_id,NEW.payment_id,NEW.idempotency_key,NEW.callback_token,NEW.product_token,NEW.mode,NEW.created_at,NEW.sales_channel,NEW.payment_provider,NEW.currency,NEW.order_code)
 IS DISTINCT FROM ROW(OLD.order_id,OLD.payment_id,OLD.idempotency_key,OLD.callback_token,OLD.product_token,OLD.mode,OLD.created_at,OLD.sales_channel,OLD.payment_provider,OLD.currency,OLD.order_code)
 THEN RAISE EXCEPTION 'PAYMENT_IDENTITY_IMMUTABLE'; END IF;
 IF NEW.status<>OLD.status AND NOT (
  (OLD.status IN ('CREATE_PENDING','CREATE_UNKNOWN') AND NEW.status IN ('CREATE_UNKNOWN','PENDING','PAID','EXPIRED','CANCELED','PAYMENT_REVIEW','FAILED')) OR
  (OLD.status='PENDING' AND NEW.status IN ('PAID','EXPIRED','CANCELED','PAYMENT_REVIEW')) OR
  (OLD.status IN ('EXPIRED','CANCELED','FAILED') AND NEW.status='PAYMENT_REVIEW')
 ) THEN RAISE EXCEPTION 'ILLEGAL_INTENT_TRANSITION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payment_intents_state_guard BEFORE UPDATE ON payment_intents FOR EACH ROW EXECUTE FUNCTION guard_intent_transition();
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['payment_intents','payment_event_inbox','payment_events','payment_notifications'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
REVOKE ALL ON payos_order_code_seq FROM PUBLIC;
COMMIT;
