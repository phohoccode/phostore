-- Bounded supplier GET recovery for purchases already fenced for dispatch.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE api_v2_supplier_purchases
  ADD COLUMN IF NOT EXISTS poll_attempts integer NOT NULL DEFAULT 0 CHECK(poll_attempts BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS poll_after timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS poll_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE api_v2_fulfillment_inbox
  ADD COLUMN IF NOT EXISTS provider_reference_sealed jsonb CHECK(provider_reference_sealed IS NULL OR (
    result='PENDING' AND supplier_id='vuavia' AND provider_reference_hash IS NOT NULL
    AND jsonb_typeof(provider_reference_sealed)='object'
    AND provider_reference_sealed ?& ARRAY['ciphertext','nonce','authTag','keyVersion']
  ));

CREATE INDEX api_v2_supplier_poll_due_idx
  ON api_v2_supplier_purchases(poll_after,id)
  WHERE state='PENDING' AND poll_enabled AND NOT needs_review;

CREATE OR REPLACE FUNCTION api_v2_guard_purchase_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_PURCHASE_IMMUTABLE'; END IF;
 IF (to_jsonb(NEW)-ARRAY['state','needs_review','dispatch_token','dispatched_at','confirmed_event_key',
      'provider_reference_hash','poll_attempts','poll_after','poll_enabled','updated_at']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['state','needs_review','dispatch_token','dispatched_at','confirmed_event_key',
      'provider_reference_hash','poll_attempts','poll_after','poll_enabled','updated_at'])
    OR (OLD.dispatch_token IS NOT NULL AND ROW(NEW.dispatch_token,NEW.dispatched_at) IS DISTINCT FROM ROW(OLD.dispatch_token,OLD.dispatched_at))
    OR (OLD.confirmed_event_key IS NOT NULL AND NEW.confirmed_event_key IS DISTINCT FROM OLD.confirmed_event_key)
    OR (OLD.provider_reference_hash IS NOT NULL AND NEW.provider_reference_hash IS DISTINCT FROM OLD.provider_reference_hash)
    OR (OLD.needs_review AND NOT NEW.needs_review)
    OR NEW.poll_attempts NOT BETWEEN OLD.poll_attempts AND OLD.poll_attempts+1
    OR NEW.poll_after<OLD.poll_after
    OR (NEW.poll_attempts<>OLD.poll_attempts AND (
        NOT OLD.poll_enabled OR OLD.state<>'PENDING' OR OLD.needs_review
        OR NEW.poll_after<=OLD.poll_after))
    OR (NEW.poll_enabled AND (NEW.state<>'PENDING' OR NEW.needs_review OR
        NOT (NEW.supplier_id='sumistore' OR (NEW.supplier_id='vuavia' AND NEW.provider_reference_hash IS NOT NULL))))
 THEN RAISE EXCEPTION 'API_V2_PURCHASE_IMMUTABLE'; END IF;
 IF NEW.state<>OLD.state AND NOT (
    (OLD.state='READY' AND NEW.state IN ('DISPATCHING','REVIEW')) OR
    (OLD.state='DISPATCHING' AND NEW.state IN ('PENDING','CONFIRMED','FAILED','REVIEW')) OR
    (OLD.state='PENDING' AND NEW.state IN ('CONFIRMED','FAILED','REVIEW')) OR
    (OLD.state='FAILED' AND NEW.state='REVIEW')) THEN RAISE EXCEPTION 'API_V2_PURCHASE_ILLEGAL_TRANSITION'; END IF;
 RETURN NEW;
END $$;

COMMIT;
