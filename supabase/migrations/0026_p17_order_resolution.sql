BEGIN;

-- P17 is additive: payment, purchase and delivery state remain authoritative.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_resolution_state text NOT NULL DEFAULT 'NONE';
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_resolution_state_check;
DO $$ BEGIN
  ALTER TABLE orders ADD CONSTRAINT orders_resolution_state_check CHECK (order_resolution_state IN (
    'NONE','NEEDS_REVIEW','RECONCILING','SUPPLIER_UNKNOWN','REFUND_REQUESTED',
    'REFUND_REVIEW','REFUND_PENDING_CONFIRMATION','REFUNDED','RESOLVED_DELIVERED'
  ));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  owner_telegram_snapshot text NOT NULL CHECK(owner_telegram_snapshot ~ '^[0-9]{1,30}$'),
  amount_vnd bigint NOT NULL CHECK(amount_vnd > 0 AND amount_vnd <= 9007199254740991),
  currency text NOT NULL DEFAULT 'VND' CHECK(currency='VND'),
  status text NOT NULL DEFAULT 'REQUESTED' CHECK(status IN (
    'REQUESTED','REVIEW','PENDING_CONFIRMATION','REFUNDED','REJECTED'
  )),
  reason_code text NOT NULL DEFAULT 'PAID_UNDELIVERED' CHECK(reason_code ~ '^[A-Z0-9_]{1,64}$'),
  evidence_reference text,
  evidence_hash text,
  verified_by text,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id)
);
CREATE INDEX IF NOT EXISTS refund_requests_status_idx ON refund_requests(status, updated_at, id);
ALTER TABLE refund_requests ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);
-- Read projection: old orders need no backfill or synthetic state transition.
CREATE OR REPLACE FUNCTION p17_resolution_state(payment text, purchase text, delivery text, refund text, request text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN refund='REFUNDED' THEN 'REFUNDED'
    WHEN payment='PAID' AND delivery='DELIVERED' THEN 'RESOLVED_DELIVERED'
    WHEN request='PENDING_CONFIRMATION' OR refund='REFUND_PENDING' THEN 'REFUND_PENDING_CONFIRMATION'
    WHEN request='REVIEW' THEN 'REFUND_REVIEW'
    WHEN request='REQUESTED' THEN 'REFUND_REQUESTED'
    WHEN payment<>'PAID' THEN 'NONE'
    WHEN purchase='RECONCILING' THEN 'RECONCILING'
    WHEN purchase='PURCHASING' THEN 'SUPPLIER_UNKNOWN'
    ELSE 'NEEDS_REVIEW'
  END
$$;
DROP TRIGGER IF EXISTS refund_requests_updated_at ON refund_requests;
CREATE TRIGGER refund_requests_updated_at BEFORE UPDATE ON refund_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION guard_p17_refund_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.order_id IS DISTINCT FROM NEW.order_id OR OLD.owner_telegram_snapshot IS DISTINCT FROM NEW.owner_telegram_snapshot
     OR OLD.amount_vnd IS DISTINCT FROM NEW.amount_vnd OR OLD.currency IS DISTINCT FROM NEW.currency THEN
    RAISE EXCEPTION 'P17_REFUND_SNAPSHOT_IMMUTABLE';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status='REQUESTED' AND NEW.status IN ('REVIEW','REJECTED','PENDING_CONFIRMATION')) OR
    (OLD.status='REVIEW' AND NEW.status IN ('PENDING_CONFIRMATION','REJECTED')) OR
    (OLD.status='PENDING_CONFIRMATION' AND NEW.status IN ('REFUNDED','REJECTED'))
  ) THEN RAISE EXCEPTION 'P17_ILLEGAL_REFUND_TRANSITION'; END IF;
  IF NEW.status='REFUNDED' AND (NEW.verified_by IS NULL OR NEW.verified_at IS NULL OR NEW.evidence_hash IS NULL) THEN
    RAISE EXCEPTION 'P17_REFUND_EVIDENCE_REQUIRED';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS refund_requests_guard ON refund_requests;
CREATE TRIGGER refund_requests_guard BEFORE UPDATE ON refund_requests
  FOR EACH ROW EXECUTE FUNCTION guard_p17_refund_request();

CREATE OR REPLACE FUNCTION guard_p17_order_resolution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.order_resolution_state='REFUNDED' AND NEW.fulfillment_state='DELIVERED' THEN
    RAISE EXCEPTION 'P17_REFUNDED_DELIVERED_CONFLICT';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_p17_resolution_guard ON orders;
CREATE TRIGGER orders_p17_resolution_guard BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION guard_p17_order_resolution();

CREATE TABLE IF NOT EXISTS refund_request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_request_id uuid NOT NULL REFERENCES refund_requests(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK(action ~ '^[A-Z0-9_]{1,64}$'),
  actor_subject text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE refund_request_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON refund_requests,refund_request_events FROM PUBLIC;
DROP TRIGGER IF EXISTS refund_request_events_append_only ON refund_request_events;
CREATE TRIGGER refund_request_events_append_only BEFORE UPDATE OR DELETE ON refund_request_events
  FOR EACH ROW EXECUTE FUNCTION guard_purchase_events_append_only();
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['refund_requests','refund_request_events'] LOOP
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
  END LOOP;
END $$;

COMMIT;
