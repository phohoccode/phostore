-- Explicit DBA-reviewed, additive V2 DDL. No migration/startup runner or V1 alteration.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE api_v2_payment_runtime_control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 owner text NOT NULL DEFAULT 'API_V2' CHECK(owner='API_V2'),
 merchant_fingerprint text CHECK(merchant_fingerprint ~ '^[a-f0-9]{64}$'),
 webhook_path text NOT NULL DEFAULT '/api/v2/payment/webhooks/payos'
   CHECK(webhook_path='/api/v2/payment/webhooks/payos'),
 approval_reference text,
 CHECK(NOT enabled OR (merchant_fingerprint IS NOT NULL AND length(trim(approval_reference))>0 AND approval_reference IS NOT NULL))
);
INSERT INTO api_v2_payment_runtime_control(singleton) VALUES(true);
CREATE TABLE api_v2_payments (
 id uuid PRIMARY KEY,
 checkout_intent_id uuid NOT NULL UNIQUE REFERENCES api_v2_checkout_intents(id),
 customer_id uuid NOT NULL,
 amount_vnd bigint NOT NULL CHECK(amount_vnd BETWEEN 1 AND 9007199254740991),
 currency text NOT NULL DEFAULT 'VND' CHECK(currency='VND'),
 owner text NOT NULL DEFAULT 'API_V2' CHECK(owner='API_V2'),
 merchant_fingerprint text NOT NULL CHECK(merchant_fingerprint ~ '^[a-f0-9]{64}$'),
 order_code bigint NOT NULL UNIQUE CHECK(order_code BETWEEN 1000000000000 AND 9000000000000),
 description text NOT NULL UNIQUE CHECK(description ~ '^V2[A-F0-9]{16}$'),
 status text NOT NULL DEFAULT 'RESERVED' CHECK(status IN ('RESERVED','PENDING','PAID','PAYMENT_REVIEW')),
 provider_link_id text UNIQUE CHECK(length(provider_link_id) BETWEEN 1 AND 128),
 receipt_hash text UNIQUE CHECK(receipt_hash ~ '^[a-f0-9]{64}$'),
 needs_review boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status NOT IN ('PENDING','PAID') OR provider_link_id IS NOT NULL),
 CHECK(status<>'PAID' OR receipt_hash IS NOT NULL),
 CHECK(expires_at>created_at)
);
CREATE INDEX api_v2_payment_customer_idx ON api_v2_payments(customer_id,created_at DESC,id);
CREATE TABLE api_v2_payment_inbox (
 event_key text PRIMARY KEY CHECK(event_key ~ '^[a-f0-9]{64}$'),
 merchant_fingerprint text NOT NULL CHECK(merchant_fingerprint ~ '^[a-f0-9]{64}$'),
 raw_body_hash text NOT NULL CHECK(raw_body_hash ~ '^[a-f0-9]{64}$'),
 order_code bigint NOT NULL CHECK(order_code>0 AND order_code<=9007199254740991),
 link_id text NOT NULL CHECK(length(link_id) BETWEEN 1 AND 128),
 receipt_hash text NOT NULL CHECK(receipt_hash ~ '^[a-f0-9]{64}$'),
 amount_vnd bigint NOT NULL CHECK(amount_vnd BETWEEN 0 AND 9007199254740991),
 currency text NOT NULL CHECK(length(currency) BETWEEN 1 AND 10),
 remote_status text NOT NULL CHECK(remote_status IN ('PAID','PAYMENT_REVIEW')),
 description text CHECK(description ~ '^(?:[A-Za-z0-9]{1,32} )?V2[A-F0-9]{16}$'),
 signature_verified boolean NOT NULL DEFAULT true CHECK(signature_verified),
 received_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz,
 payment_id uuid REFERENCES api_v2_payments(id),
 result text CHECK(result IN ('UNKNOWN_ORDER','PAID','DUPLICATE_RECEIPT','REVIEW'))
);
CREATE INDEX api_v2_payment_inbox_pending_idx ON api_v2_payment_inbox(order_code,received_at) WHERE processed_at IS NULL;
CREATE TABLE api_v2_payment_reviews (
 event_key text PRIMARY KEY REFERENCES api_v2_payment_inbox(event_key),
 payment_id uuid NOT NULL REFERENCES api_v2_payments(id),
 reason text NOT NULL CHECK(reason IN ('OWNERSHIP_UNPROVEN','AMOUNT_MISMATCH','ASSOCIATION_MISMATCH',
   'PROVIDER_REVIEW','LATE_OR_CLOSED_PAYMENT','REFERENCE_REUSED','ADDITIONAL_PAYMENT')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE api_v2_payment_outbox (
 id uuid PRIMARY KEY,
 payment_id uuid NOT NULL REFERENCES api_v2_payments(id),
 dedupe_key text NOT NULL UNIQUE CHECK(length(dedupe_key) BETWEEN 1 AND 200),
 kind text NOT NULL CHECK(kind IN ('CREATE_LINK','PAYMENT_CONFIRMED','RECONCILE_REQUIRED')),
 dispatch_state text NOT NULL DEFAULT 'BLOCKED' CHECK(dispatch_state='BLOCKED'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION api_v2_guard_payment_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_PAYMENT_IMMUTABLE'; END IF;
 IF ROW(NEW.id,NEW.checkout_intent_id,NEW.customer_id,NEW.amount_vnd,NEW.currency,NEW.owner,
   NEW.merchant_fingerprint,NEW.order_code,NEW.description,NEW.expires_at,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.checkout_intent_id,OLD.customer_id,OLD.amount_vnd,OLD.currency,OLD.owner,
   OLD.merchant_fingerprint,OLD.order_code,OLD.description,OLD.expires_at,OLD.created_at)
   OR (OLD.provider_link_id IS NOT NULL AND NEW.provider_link_id IS DISTINCT FROM OLD.provider_link_id)
   OR (OLD.receipt_hash IS NOT NULL AND NEW.receipt_hash IS DISTINCT FROM OLD.receipt_hash)
   OR (OLD.needs_review AND NOT NEW.needs_review)
 THEN RAISE EXCEPTION 'API_V2_PAYMENT_IMMUTABLE'; END IF;
 IF NEW.status<>OLD.status AND NOT (
   (OLD.status='RESERVED' AND NEW.status IN ('PENDING','PAYMENT_REVIEW')) OR
   (OLD.status='PENDING' AND NEW.status IN ('PAID','PAYMENT_REVIEW'))
 ) THEN RAISE EXCEPTION 'API_V2_PAYMENT_ILLEGAL_TRANSITION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER api_v2_payments_guard BEFORE UPDATE OR DELETE ON api_v2_payments
 FOR EACH ROW EXECUTE FUNCTION api_v2_guard_payment_snapshot();
CREATE FUNCTION api_v2_guard_payment_inbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_EVIDENCE_IMMUTABLE'; END IF;
 IF (to_jsonb(NEW)-ARRAY['processed_at','payment_id','result']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['processed_at','payment_id','result']) OR
    (OLD.processed_at IS NOT NULL AND NEW IS DISTINCT FROM OLD)
 THEN RAISE EXCEPTION 'API_V2_EVIDENCE_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER api_v2_payment_inbox_guard BEFORE UPDATE OR DELETE ON api_v2_payment_inbox
 FOR EACH ROW EXECUTE FUNCTION api_v2_guard_payment_inbox();
CREATE TRIGGER api_v2_payment_review_guard BEFORE UPDATE OR DELETE ON api_v2_payment_reviews
 FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent();
CREATE TRIGGER api_v2_payment_outbox_guard BEFORE UPDATE OR DELETE ON api_v2_payment_outbox
 FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent();
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['api_v2_payment_runtime_control','api_v2_payments','api_v2_payment_inbox',
   'api_v2_payment_reviews','api_v2_payment_outbox'] LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
COMMIT;
