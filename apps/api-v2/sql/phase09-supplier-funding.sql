-- Additive V2-only supplier funding, after phase07. Manual staging rehearsal only.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE api_v2_supplier_funding_reservations (
 purchase_id uuid PRIMARY KEY REFERENCES api_v2_supplier_purchases(id),
 supplier_id text NOT NULL,
 amount_vnd bigint NOT NULL CHECK(amount_vnd BETWEEN 1 AND 9007199254740991),
 balance_checked_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'RESERVED' CHECK(state IN ('RESERVED','SETTLED','RELEASED')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_v2_funding_supplier_idx ON api_v2_supplier_funding_reservations(supplier_id,state);
CREATE TABLE api_v2_delivery_retry_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 purchase_id uuid NOT NULL REFERENCES api_v2_supplier_purchases(id),
 channel text NOT NULL CHECK(channel IN ('WEBSITE','TELEGRAM')),
 requested_by text NOT NULL,
 dedupe_key text NOT NULL UNIQUE,
 dispatch_state text NOT NULL DEFAULT 'BLOCKED' CHECK(dispatch_state IN ('BLOCKED','SANDBOX_SENT')),
 notification_hash text CHECK(notification_hash IS NULL OR notification_hash ~ '^[a-f0-9]{64}$'),
 notified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_v2_delivery_retry_purchase_idx
 ON api_v2_delivery_retry_requests(purchase_id,created_at DESC);
ALTER TABLE api_v2_delivery_retry_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_delivery_retry_requests FROM PUBLIC;
CREATE FUNCTION api_v2_guard_funding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_FUNDING_IMMUTABLE'; END IF;
 IF TG_OP='INSERT' THEN
   IF NEW.state<>'RESERVED' OR NOT EXISTS (
     SELECT 1 FROM api_v2_supplier_purchases p WHERE p.id=NEW.purchase_id
       AND p.supplier_id=NEW.supplier_id AND p.total_cost_vnd=NEW.amount_vnd AND p.state='READY'
   ) THEN RAISE EXCEPTION 'API_V2_FUNDING_BINDING_INVALID'; END IF;
   RETURN NEW;
 END IF;
 IF ROW(NEW.purchase_id,NEW.supplier_id,NEW.amount_vnd,NEW.balance_checked_at,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.purchase_id,OLD.supplier_id,OLD.amount_vnd,OLD.balance_checked_at,OLD.created_at)
   OR OLD.state<>'RESERVED'
   OR NEW.state NOT IN ('SETTLED','RELEASED')
   OR (NEW.state='SETTLED' AND NOT EXISTS(SELECT 1 FROM api_v2_supplier_purchases p
     WHERE p.id=NEW.purchase_id AND p.state='CONFIRMED' AND NOT p.needs_review))
   OR (NEW.state='RELEASED' AND EXISTS(SELECT 1 FROM api_v2_purchase_dispatch_fences f
     WHERE f.purchase_id=NEW.purchase_id))
 THEN RAISE EXCEPTION 'API_V2_FUNDING_ILLEGAL_TRANSITION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER api_v2_funding_guard BEFORE INSERT OR UPDATE OR DELETE
 ON api_v2_supplier_funding_reservations FOR EACH ROW EXECUTE FUNCTION api_v2_guard_funding();
ALTER TABLE api_v2_supplier_funding_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_supplier_funding_reservations FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON api_v2_supplier_funding_reservations FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON api_v2_supplier_funding_reservations FROM authenticated; END IF;
END $$;
COMMIT;
