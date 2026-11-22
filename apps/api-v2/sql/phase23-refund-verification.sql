-- Facts are inserted by a separate bank reconciliation identity, never an API runtime role.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE api_v2_refund_verifications (
  refund_request_id uuid PRIMARY KEY,
  payment_id uuid NOT NULL,
  amount_vnd bigint NOT NULL CHECK(amount_vnd BETWEEN 1 AND 9007199254740991),
  currency text NOT NULL CHECK(currency='VND'),
  evidence_reference text NOT NULL CHECK(length(evidence_reference) BETWEEN 1 AND 160),
  evidence_hash text NOT NULL CHECK(evidence_hash ~ '^[a-f0-9]{64}$'),
  bank_transfer_hash text NOT NULL UNIQUE CHECK(bank_transfer_hash ~ '^[a-f0-9]{64}$'),
  verified_by text NOT NULL CHECK(verified_by ~ '^[A-Za-z0-9_.:-]{1,128}$'),
  verified_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(verified_at<=created_at),
  FOREIGN KEY(refund_request_id,payment_id) REFERENCES api_v2_refund_requests(id,payment_id)
);
CREATE TRIGGER api_v2_refund_verification_immutable BEFORE UPDATE OR DELETE
  ON api_v2_refund_verifications FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent();
CREATE FUNCTION api_v2_guard_refund_verification_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM api_v2_refund_requests r
    WHERE r.id=NEW.refund_request_id AND r.payment_id=NEW.payment_id
      AND r.status='PENDING_CONFIRMATION' AND r.amount_vnd=NEW.amount_vnd
      AND r.evidence_reference=NEW.evidence_reference AND r.evidence_hash=NEW.evidence_hash
      AND NEW.verified_at>=r.created_at
  ) THEN RAISE EXCEPTION 'API_V2_REFUND_VERIFICATION_BINDING_INVALID'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_refund_verification_binding BEFORE INSERT
  ON api_v2_refund_verifications FOR EACH ROW EXECUTE FUNCTION api_v2_guard_refund_verification_insert();
ALTER TABLE api_v2_refund_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_refund_verifications FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_refund_verifications FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_refund_verifications FROM authenticated;
  END IF;
END $$;

ALTER TABLE api_v2_refund_events DROP CONSTRAINT api_v2_refund_events_action_check,
  ADD CONSTRAINT api_v2_refund_events_action_check CHECK(action IN (
    'REQUESTED','REVIEW','RECONCILE','PENDING_CONFIRMATION','RECORD_MANUAL_REFUND','REJECTED','REFUNDED'
  ));

CREATE OR REPLACE FUNCTION api_v2_guard_refund_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_REFUND_IMMUTABLE'; END IF;
  IF TG_OP='UPDATE' THEN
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
      (OLD.status='REVIEW' AND NEW.status IN ('PENDING_CONFIRMATION','REJECTED')) OR
      (OLD.status='PENDING_CONFIRMATION' AND NEW.status='REFUNDED')
    ) THEN RAISE EXCEPTION 'API_V2_REFUND_ILLEGAL_TRANSITION'; END IF;
  ELSIF NEW.status<>'REQUESTED' OR NEW.revision<>1 THEN
    RAISE EXCEPTION 'API_V2_REFUND_ILLEGAL_TRANSITION';
  END IF;

  IF TG_OP='INSERT' OR NEW.status IN ('PENDING_CONFIRMATION','REFUNDED') THEN
    PERFORM 1 FROM api_v2_payments p
    WHERE p.id=NEW.payment_id AND p.customer_id=NEW.customer_id AND p.amount_vnd=NEW.amount_vnd
      AND p.owner='API_V2' AND p.status='PAID' AND NOT p.needs_review AND p.currency='VND'
      AND EXISTS(SELECT 1 FROM api_v2_payment_inbox e WHERE e.payment_id=p.id
        AND e.result='PAID' AND e.signature_verified AND e.processed_at IS NOT NULL
        AND e.receipt_hash=p.receipt_hash AND e.merchant_fingerprint=p.merchant_fingerprint
        AND e.order_code=p.order_code AND e.link_id=p.provider_link_id
        AND e.amount_vnd=p.amount_vnd AND e.currency=p.currency)
    FOR SHARE OF p;
    IF NOT FOUND THEN RAISE EXCEPTION 'API_V2_REFUND_CAPTURE_REQUIRED'; END IF;
  END IF;

  IF NEW.status IN ('PENDING_CONFIRMATION','REFUNDED') THEN
    IF NEW.evidence_hash IS NULL THEN RAISE EXCEPTION 'API_V2_REFUND_EVIDENCE_REQUIRED'; END IF;
    IF EXISTS(SELECT 1 FROM api_v2_supplier_purchases s WHERE s.payment_id=NEW.payment_id
      AND (s.dispatch_token IS NOT NULL OR s.state NOT IN ('READY','FAILED')))
    THEN RAISE EXCEPTION 'API_V2_REFUND_OUTCOME_UNCERTAIN'; END IF;
  END IF;
  IF NEW.status='REFUNDED' AND NOT EXISTS(
    SELECT 1 FROM api_v2_refund_verifications v
    WHERE v.refund_request_id=NEW.id AND v.payment_id=NEW.payment_id AND v.amount_vnd=NEW.amount_vnd
      AND v.currency='VND' AND v.evidence_reference=NEW.evidence_reference AND v.evidence_hash=NEW.evidence_hash
      AND v.verified_at>=NEW.created_at AND v.verified_at<=clock_timestamp()
  ) THEN RAISE EXCEPTION 'API_V2_REFUND_NOT_VERIFIED'; END IF;
  RETURN NEW;
END $$;
COMMIT;
