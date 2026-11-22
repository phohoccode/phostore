-- Native refund request ledger for V2 payments. Additive, DBA-applied only.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE api_v2_refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL UNIQUE REFERENCES api_v2_payments(id),
  customer_id uuid NOT NULL,
  amount_vnd bigint NOT NULL CHECK(amount_vnd BETWEEN 1 AND 9007199254740991),
  status text NOT NULL DEFAULT 'REQUESTED'
    CHECK(status IN ('REQUESTED','REVIEW','PENDING_CONFIRMATION','REFUNDED','REJECTED')),
  revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
  evidence_reference text,
  evidence_hash text CHECK(evidence_hash IS NULL OR evidence_hash ~ '^[a-f0-9]{64}$'),
  rejection_reason text,
  manual_refund_amount_vnd bigint,
  manual_refund_method text,
  manual_refund_transferred_at timestamptz,
  manual_refund_notes text,
  manual_refund_confirmed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id,payment_id),
  CHECK ((evidence_reference IS NULL)=(evidence_hash IS NULL)),
  CHECK (status<>'REJECTED' OR NULLIF(btrim(rejection_reason),'') IS NOT NULL),
  CHECK (manual_refund_amount_vnd IS NULL OR (
    manual_refund_amount_vnd=amount_vnd AND manual_refund_method IS NOT DISTINCT FROM 'BANK_TRANSFER'
    AND manual_refund_transferred_at IS NOT NULL AND manual_refund_confirmed
    AND NULLIF(btrim(manual_refund_notes),'') IS NOT NULL AND evidence_hash IS NOT NULL
  ))
);
CREATE TABLE api_v2_refund_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_request_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  action text NOT NULL CHECK(action IN ('REQUESTED','REVIEW','RECONCILE','PENDING_CONFIRMATION','RECORD_MANUAL_REFUND','REJECTED')),
  actor_subject text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(metadata)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (refund_request_id,payment_id) REFERENCES api_v2_refund_requests(id,payment_id)
);
CREATE INDEX api_v2_refund_status_idx ON api_v2_refund_requests(status,updated_at,id);
CREATE INDEX api_v2_refund_events_payment_idx ON api_v2_refund_events(payment_id,created_at,id);
CREATE UNIQUE INDEX api_v2_refund_evidence_ref_idx ON api_v2_refund_requests(lower(btrim(evidence_reference)));
CREATE FUNCTION api_v2_guard_refund_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_REFUND_IMMUTABLE'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'REQUESTED' OR NEW.revision<>1
      OR NOT EXISTS(
        SELECT 1 FROM api_v2_payments p JOIN api_v2_payment_inbox e ON e.payment_id=p.id
        WHERE p.id=NEW.payment_id AND p.customer_id=NEW.customer_id AND p.amount_vnd=NEW.amount_vnd
          AND p.status='PAID' AND NOT p.needs_review
          AND e.result='PAID' AND e.signature_verified AND e.processed_at IS NOT NULL
          AND e.receipt_hash=p.receipt_hash AND e.merchant_fingerprint=p.merchant_fingerprint
          AND e.order_code=p.order_code AND e.link_id=p.provider_link_id
          AND e.amount_vnd=p.amount_vnd AND e.currency=p.currency
      )
    THEN RAISE EXCEPTION 'API_V2_REFUND_CAPTURE_REQUIRED'; END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id,NEW.payment_id,NEW.customer_id,NEW.amount_vnd,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.id,OLD.payment_id,OLD.customer_id,OLD.amount_vnd,OLD.created_at)
     OR NEW.revision<>OLD.revision+1
     OR OLD.status IN ('REFUNDED','REJECTED')
     OR (OLD.evidence_hash IS NOT NULL AND ROW(NEW.evidence_reference,NEW.evidence_hash)
       IS DISTINCT FROM ROW(OLD.evidence_reference,OLD.evidence_hash))
     OR (OLD.manual_refund_amount_vnd IS NOT NULL AND
       ROW(NEW.manual_refund_amount_vnd,NEW.manual_refund_method,NEW.manual_refund_transferred_at,
         NEW.manual_refund_notes,NEW.manual_refund_confirmed)
       IS DISTINCT FROM ROW(OLD.manual_refund_amount_vnd,OLD.manual_refund_method,OLD.manual_refund_transferred_at,
         OLD.manual_refund_notes,OLD.manual_refund_confirmed))
  THEN RAISE EXCEPTION 'API_V2_REFUND_IMMUTABLE'; END IF;
  IF NEW.status<>OLD.status AND NOT (
    (OLD.status='REQUESTED' AND NEW.status IN ('REVIEW','REJECTED')) OR
    (OLD.status='REVIEW' AND NEW.status IN ('PENDING_CONFIRMATION','REJECTED'))
  ) THEN RAISE EXCEPTION 'API_V2_REFUND_ILLEGAL_TRANSITION'; END IF;
  IF NEW.status='PENDING_CONFIRMATION' THEN
    IF NEW.evidence_hash IS NULL THEN RAISE EXCEPTION 'API_V2_REFUND_EVIDENCE_REQUIRED'; END IF;
    PERFORM 1 FROM api_v2_payments p WHERE p.id=NEW.payment_id
      AND p.status='PAID' AND NOT p.needs_review FOR SHARE;
    IF NOT FOUND OR EXISTS(SELECT 1 FROM api_v2_supplier_purchases s WHERE s.payment_id=NEW.payment_id
      AND (s.dispatch_token IS NOT NULL OR s.state NOT IN ('READY','FAILED')))
    THEN RAISE EXCEPTION 'API_V2_REFUND_OUTCOME_UNCERTAIN'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_refund_guard BEFORE INSERT OR UPDATE OR DELETE ON api_v2_refund_requests
 FOR EACH ROW EXECUTE FUNCTION api_v2_guard_refund_request();
CREATE TRIGGER api_v2_refund_events_immutable BEFORE UPDATE OR DELETE ON api_v2_refund_events
 FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent();
ALTER TABLE api_v2_refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_v2_refund_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_refund_requests,api_v2_refund_events FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_refund_requests,api_v2_refund_events FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_refund_requests,api_v2_refund_events FROM authenticated;
  END IF;
END $$;
COMMIT;
