-- Additive V2-only schema, applied explicitly by a DBA; never at application startup.
-- Run in the same trusted search_path as V2. No V1 table/trigger is changed.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE api_v2_checkout_intents (
 id uuid PRIMARY KEY,
 -- Historical snapshot IDs are validated by the service transaction. Do not
 -- add deletion blockers to V1 customers/products through new foreign keys.
 customer_id uuid NOT NULL,
 request_hash text NOT NULL UNIQUE CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'),
 store_product_id uuid NOT NULL,
 product_title_snapshot text NOT NULL CHECK(length(product_title_snapshot) BETWEEN 1 AND 1000),
 product_version_snapshot integer NOT NULL CHECK(product_version_snapshot>0),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 unit_price_vnd bigint NOT NULL CHECK(unit_price_vnd>0 AND unit_price_vnd<=9007199254740991),
 total_vnd bigint NOT NULL CHECK(total_vnd>0 AND total_vnd<=9007199254740991 AND total_vnd=unit_price_vnd*quantity),
 discount_snapshot jsonb,
 supplier_binding_snapshot jsonb NOT NULL CHECK(jsonb_typeof(supplier_binding_snapshot)='object'),
 quote_expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 owner text NOT NULL DEFAULT 'API_V2' CHECK(owner='API_V2'),
 state text NOT NULL DEFAULT 'AWAITING_PAYMENT_ACTIVATION' CHECK(state='AWAITING_PAYMENT_ACTIVATION'),
 payment_enabled boolean NOT NULL DEFAULT false CHECK(payment_enabled=false)
);
CREATE INDEX api_v2_checkout_customer_idx ON api_v2_checkout_intents(customer_id,created_at DESC,id);
CREATE FUNCTION api_v2_guard_checkout_intent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'API_V2_INTENT_IMMUTABLE';
END $$;
CREATE TRIGGER api_v2_checkout_immutable BEFORE UPDATE OR DELETE ON api_v2_checkout_intents
 FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent();
ALTER TABLE api_v2_checkout_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_checkout_intents FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
   REVOKE ALL ON api_v2_checkout_intents FROM anon;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
   REVOKE ALL ON api_v2_checkout_intents FROM authenticated;
 END IF;
END $$;
COMMIT;
