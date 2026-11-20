-- V2-only additive schema; DBA-reviewed, applied manually after phases 5/6.
BEGIN;
SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s';
CREATE TABLE api_v2_fulfillment_runtime_control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false,
 owner text NOT NULL DEFAULT 'API_V2' CHECK(owner='API_V2'), approval_reference text,
 CHECK(NOT enabled OR (approval_reference IS NOT NULL AND length(trim(approval_reference))>0))
);
INSERT INTO api_v2_fulfillment_runtime_control(singleton) VALUES(true);
CREATE TABLE api_v2_fulfillment_supplier_control (
 supplier_id text PRIMARY KEY CHECK(supplier_id ~ '^[a-z][a-z0-9_-]{1,63}$'), enabled boolean NOT NULL DEFAULT false,
 approval_reference text, CHECK(NOT enabled OR (approval_reference IS NOT NULL AND length(trim(approval_reference))>0))
);
INSERT INTO api_v2_fulfillment_supplier_control(supplier_id) VALUES('sumistore'),('canboso'),('vuavia');
CREATE TABLE api_v2_supplier_purchases (
 id uuid PRIMARY KEY, payment_id uuid NOT NULL UNIQUE REFERENCES api_v2_payments(id),
 checkout_intent_id uuid NOT NULL UNIQUE REFERENCES api_v2_checkout_intents(id), customer_id uuid NOT NULL,
 supplier_id text NOT NULL CHECK(supplier_id ~ '^[a-z][a-z0-9_-]{1,63}$'), operation_key text NOT NULL UNIQUE CHECK(length(operation_key) BETWEEN 1 AND 200),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 unit_cost_vnd bigint NOT NULL CHECK(unit_cost_vnd BETWEEN 1 AND 9007199254740991),
 total_cost_vnd bigint NOT NULL CHECK(total_cost_vnd BETWEEN 1 AND 9007199254740991 AND total_cost_vnd=unit_cost_vnd::numeric*quantity),
 source_snapshot jsonb NOT NULL CHECK(jsonb_typeof(source_snapshot)='object'),
 state text NOT NULL DEFAULT 'READY' CHECK(state IN ('READY','DISPATCHING','PENDING','CONFIRMED','FAILED','REVIEW')),
 needs_review boolean NOT NULL DEFAULT false,
 dispatch_token uuid UNIQUE, dispatched_at timestamptz,
 confirmed_event_key text CHECK(confirmed_event_key ~ '^[a-f0-9]{64}$'),
 provider_reference_hash text CHECK(provider_reference_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((dispatch_token IS NULL)=(dispatched_at IS NULL)),
 CHECK(state NOT IN ('DISPATCHING','PENDING','CONFIRMED','FAILED') OR dispatch_token IS NOT NULL),
 CHECK(state<>'CONFIRMED' OR (confirmed_event_key IS NOT NULL AND provider_reference_hash IS NOT NULL))
);
CREATE INDEX api_v2_purchase_customer_idx ON api_v2_supplier_purchases(customer_id,created_at DESC,id);
-- One durable POST fence per purchase. No runtime role in phase7 can insert it.
CREATE TABLE api_v2_purchase_dispatch_fences (
 purchase_id uuid PRIMARY KEY REFERENCES api_v2_supplier_purchases(id), dispatch_token uuid NOT NULL UNIQUE,
 fenced_at timestamptz NOT NULL DEFAULT now(), CHECK(dispatch_token IS NOT NULL)
);
CREATE TABLE api_v2_fulfillment_inbox (
 event_key text PRIMARY KEY CHECK(event_key ~ '^[a-f0-9]{64}$'),
 payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'), raw_body_hash text NOT NULL CHECK(raw_body_hash ~ '^[a-f0-9]{64}$'),
 purchase_id uuid NOT NULL REFERENCES api_v2_supplier_purchases(id), supplier_id text NOT NULL,
 dispatch_token uuid NOT NULL,
 result text NOT NULL CHECK(result IN ('CONFIRMED','PENDING','FAILED','UNKNOWN')),
 quantity integer CHECK(quantity BETWEEN 1 AND 100), unit_cost_vnd bigint CHECK(unit_cost_vnd BETWEEN 1 AND 9007199254740991),
 currency text CHECK(currency='VND'), provider_reference_hash text,
 delivery_hash text, delivery_count integer CHECK(delivery_count BETWEEN 1 AND 100),
 ciphertext bytea, nonce bytea, auth_tag bytea, key_version text,
 auth_protocol text NOT NULL DEFAULT 'INTERNAL_RELAY_HMAC_V1' CHECK(auth_protocol='INTERNAL_RELAY_HMAC_V1'),
 received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz,
 outcome text CHECK(outcome IN ('CONFIRMED','PENDING','FAILED','REVIEW','DUPLICATE')),
 CHECK(provider_reference_hash IS NULL OR provider_reference_hash ~ '^[a-f0-9]{64}$'),
 CHECK(delivery_hash IS NULL OR delivery_hash ~ '^[a-f0-9]{64}$'),
 CHECK((ciphertext IS NULL AND nonce IS NULL AND auth_tag IS NULL AND key_version IS NULL AND delivery_count IS NULL AND delivery_hash IS NULL)
   OR (ciphertext IS NOT NULL AND nonce IS NOT NULL AND auth_tag IS NOT NULL AND octet_length(nonce)=12 AND octet_length(auth_tag)=16 AND key_version IS NOT NULL AND delivery_count IS NOT NULL AND delivery_hash IS NOT NULL))
);
CREATE INDEX api_v2_fulfillment_pending_idx ON api_v2_fulfillment_inbox(purchase_id,received_at,event_key) WHERE processed_at IS NULL;
CREATE TABLE api_v2_fulfillment_reviews (
 event_key text PRIMARY KEY REFERENCES api_v2_fulfillment_inbox(event_key), purchase_id uuid NOT NULL REFERENCES api_v2_supplier_purchases(id),
 reason text NOT NULL CHECK(reason IN ('PAYMENT_REVIEW','TERMS_MISMATCH','INVALID_DELIVERY','UNKNOWN_OUTCOME','CONFLICTING_RESULT','REFERENCE_REUSED')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE api_v2_fulfillment_outbox (
 id uuid PRIMARY KEY, purchase_id uuid NOT NULL REFERENCES api_v2_supplier_purchases(id), dedupe_key text NOT NULL UNIQUE,
 kind text NOT NULL CHECK(kind IN ('DISPATCH','FULFILLMENT_CONFIRMED','RECONCILE_REQUIRED')),
 dispatch_state text NOT NULL DEFAULT 'BLOCKED' CHECK(dispatch_state='BLOCKED'), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE api_v2_delivery_records (
 id uuid PRIMARY KEY, purchase_id uuid NOT NULL UNIQUE REFERENCES api_v2_supplier_purchases(id),
 event_key text NOT NULL UNIQUE REFERENCES api_v2_fulfillment_inbox(event_key),
 delivery_hash text NOT NULL CHECK(delivery_hash ~ '^[a-f0-9]{64}$'), delivery_count integer NOT NULL CHECK(delivery_count BETWEEN 1 AND 100),
 ciphertext bytea NOT NULL, nonce bytea NOT NULL CHECK(octet_length(nonce)=12), auth_tag bytea NOT NULL CHECK(octet_length(auth_tag)=16),
 key_version text NOT NULL, state text NOT NULL DEFAULT 'SEALED' CHECK(state='SEALED'), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX api_v2_supplier_receipt_unique ON api_v2_supplier_purchases(supplier_id,provider_reference_hash) WHERE provider_reference_hash IS NOT NULL;
CREATE FUNCTION api_v2_guard_purchase_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_PURCHASE_IMMUTABLE'; END IF;
 IF (to_jsonb(NEW)-ARRAY['state','needs_review','dispatch_token','dispatched_at','confirmed_event_key','provider_reference_hash','updated_at']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['state','needs_review','dispatch_token','dispatched_at','confirmed_event_key','provider_reference_hash','updated_at'])
    OR (OLD.dispatch_token IS NOT NULL AND ROW(NEW.dispatch_token,NEW.dispatched_at) IS DISTINCT FROM ROW(OLD.dispatch_token,OLD.dispatched_at))
    OR (OLD.confirmed_event_key IS NOT NULL AND NEW.confirmed_event_key IS DISTINCT FROM OLD.confirmed_event_key)
    OR (OLD.provider_reference_hash IS NOT NULL AND NEW.provider_reference_hash IS DISTINCT FROM OLD.provider_reference_hash)
    OR (OLD.needs_review AND NOT NEW.needs_review) THEN RAISE EXCEPTION 'API_V2_PURCHASE_IMMUTABLE'; END IF;
 IF NEW.state<>OLD.state AND NOT (
    (OLD.state='READY' AND NEW.state IN ('DISPATCHING','REVIEW')) OR
    (OLD.state='DISPATCHING' AND NEW.state IN ('PENDING','CONFIRMED','FAILED','REVIEW')) OR
    (OLD.state='PENDING' AND NEW.state IN ('CONFIRMED','FAILED','REVIEW')) OR
    (OLD.state='FAILED' AND NEW.state='REVIEW')) THEN RAISE EXCEPTION 'API_V2_PURCHASE_ILLEGAL_TRANSITION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER api_v2_purchase_guard BEFORE UPDATE OR DELETE ON api_v2_supplier_purchases FOR EACH ROW EXECUTE FUNCTION api_v2_guard_purchase_snapshot();
CREATE FUNCTION api_v2_guard_fulfillment_inbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_FULFILLMENT_EVIDENCE_IMMUTABLE'; END IF;
 IF (to_jsonb(NEW)-ARRAY['processed_at','outcome']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['processed_at','outcome'])
    OR (OLD.processed_at IS NOT NULL AND NEW IS DISTINCT FROM OLD) THEN RAISE EXCEPTION 'API_V2_FULFILLMENT_EVIDENCE_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER api_v2_fulfillment_inbox_guard BEFORE UPDATE OR DELETE ON api_v2_fulfillment_inbox FOR EACH ROW EXECUTE FUNCTION api_v2_guard_fulfillment_inbox();
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['api_v2_purchase_dispatch_fences','api_v2_fulfillment_reviews','api_v2_fulfillment_outbox','api_v2_delivery_records'] LOOP
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent()',t||'_immutable',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['api_v2_fulfillment_runtime_control','api_v2_fulfillment_supplier_control','api_v2_supplier_purchases','api_v2_purchase_dispatch_fences',
   'api_v2_fulfillment_inbox','api_v2_fulfillment_reviews','api_v2_fulfillment_outbox','api_v2_delivery_records'] LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t); EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
COMMIT;
