BEGIN;
-- Forward-only and repeatable. Never authorize or rewrite historical jobs.
CREATE TABLE IF NOT EXISTS fulfillment_runtime_control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 cutover_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO fulfillment_runtime_control(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS fulfillment_backlog_authorizations (
 order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
 approved_by text NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),
 reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 300)
);
CREATE TABLE IF NOT EXISTS fulfillment_delivery_parts (
 fulfillment_id uuid NOT NULL REFERENCES fulfillments(id) ON DELETE RESTRICT,
 part_no integer NOT NULL CHECK(part_no BETWEEN 1 AND 100),
 state text NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','SENDING','SENT','SEND_UNKNOWN')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 dispatch_started_at timestamptz,
 message_id text,
 last_error_code text,
 PRIMARY KEY(fulfillment_id,part_no),
 CHECK(state<>'SENT' OR message_id IS NOT NULL)
);
ALTER TABLE delivery_attempts ADD COLUMN IF NOT EXISTS telegram_message_id text;
ALTER TABLE delivery_attempts ADD COLUMN IF NOT EXISTS delivery_part integer;
-- Escrow full bounded supplier response on non-confirmed results; never an outbox.
ALTER TABLE purchase_attempts ADD COLUMN IF NOT EXISTS evidence_ciphertext bytea;
ALTER TABLE purchase_attempts ADD COLUMN IF NOT EXISTS evidence_nonce bytea;
ALTER TABLE purchase_attempts ADD COLUMN IF NOT EXISTS evidence_auth_tag bytea;
ALTER TABLE purchase_attempts ADD COLUMN IF NOT EXISTS evidence_key_version text;
CREATE UNIQUE INDEX IF NOT EXISTS p08_supplier_order_unique ON supplier_purchases(supplier_order_code)
 WHERE mode='LIVE' AND supplier_order_code IS NOT NULL;
-- Prevent the same entitlement being automatically delivered across live orders.
CREATE TABLE IF NOT EXISTS fulfillment_entitlement_claims (
 fingerprint text PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['fulfillment_runtime_control','fulfillment_backlog_authorizations','fulfillment_delivery_parts','fulfillment_entitlement_claims'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
COMMIT;
