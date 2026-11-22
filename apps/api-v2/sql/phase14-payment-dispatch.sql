BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE api_v2_payment_dispatches (
  payment_id uuid NOT NULL REFERENCES api_v2_payments(id),
  operation text NOT NULL CHECK(operation IN ('CREATE_LINK','CANCEL_LINK','LOOKUP_LINK')),
  dispatch_token uuid NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'REQUESTED' CHECK(state IN ('REQUESTED','COMPLETED','REVIEW')),
  completed_at timestamptz,
  last_error text,
  lookup_attempts integer NOT NULL DEFAULT 0 CHECK(lookup_attempts BETWEEN 0 AND 3),
  lookup_after timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '30 seconds'),
  dispatched_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(payment_id,operation),
  CHECK((state='COMPLETED')=(completed_at IS NOT NULL))
);
CREATE INDEX api_v2_payment_dispatch_lookup_due
  ON api_v2_payment_dispatches(lookup_after,payment_id) WHERE state<>'COMPLETED' AND lookup_attempts<3;
CREATE FUNCTION api_v2_guard_payment_dispatch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_PAYMENT_DISPATCH_IMMUTABLE'; END IF;
  IF ROW(OLD.payment_id,OLD.operation,OLD.dispatch_token,OLD.dispatched_at)
     IS DISTINCT FROM ROW(NEW.payment_id,NEW.operation,NEW.dispatch_token,NEW.dispatched_at)
     OR OLD.state='COMPLETED'
     OR (OLD.state='REVIEW' AND NEW.state='REQUESTED')
     OR NEW.lookup_attempts NOT BETWEEN OLD.lookup_attempts AND OLD.lookup_attempts+1
     OR NEW.lookup_after<OLD.lookup_after
  THEN RAISE EXCEPTION 'API_V2_PAYMENT_DISPATCH_IMMUTABLE'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_payment_dispatch_guard BEFORE UPDATE OR DELETE
  ON api_v2_payment_dispatches FOR EACH ROW EXECUTE FUNCTION api_v2_guard_payment_dispatch();
CREATE TABLE api_v2_payment_instructions (
  payment_id uuid PRIMARY KEY REFERENCES api_v2_payments(id),
  qr_payload text NOT NULL CHECK(octet_length(qr_payload) BETWEEN 1 AND 2048),
  checkout_url text NOT NULL CHECK(length(checkout_url) BETWEEN 1 AND 2048 AND checkout_url LIKE 'https://%')
);
CREATE TRIGGER api_v2_payment_instructions_immutable BEFORE UPDATE OR DELETE
  ON api_v2_payment_instructions FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent();
ALTER TABLE api_v2_payment_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_v2_payment_instructions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_payment_dispatches,api_v2_payment_instructions FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_payment_dispatches,api_v2_payment_instructions FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_payment_dispatches,api_v2_payment_instructions FROM authenticated;
  END IF;
END $$;
COMMIT;
