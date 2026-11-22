-- Native V2 cancellation intent. Provider cancellation remains externally gated.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE api_v2_payments
  ADD COLUMN IF NOT EXISTS cancellation_state text NOT NULL DEFAULT 'NONE'
    CHECK(cancellation_state IN ('NONE','REQUESTED','REJECTED','CONFIRMED')),
  ADD COLUMN IF NOT EXISTS cancellation_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancellation_reason text;

CREATE OR REPLACE FUNCTION api_v2_guard_payment_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_PAYMENT_IMMUTABLE'; END IF;
 IF ROW(NEW.id,NEW.checkout_intent_id,NEW.customer_id,NEW.amount_vnd,NEW.currency,NEW.owner,
   NEW.merchant_fingerprint,NEW.order_code,NEW.description,NEW.expires_at,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.checkout_intent_id,OLD.customer_id,OLD.amount_vnd,OLD.currency,OLD.owner,
   OLD.merchant_fingerprint,OLD.order_code,OLD.description,OLD.expires_at,OLD.created_at)
   OR (OLD.provider_link_id IS NOT NULL AND NEW.provider_link_id IS DISTINCT FROM OLD.provider_link_id)
   OR (OLD.receipt_hash IS NOT NULL AND NEW.receipt_hash IS DISTINCT FROM OLD.receipt_hash)
   OR (OLD.needs_review AND NOT NEW.needs_review)
   OR (OLD.cancellation_state='CONFIRMED' AND NEW.cancellation_state IS DISTINCT FROM OLD.cancellation_state)
 THEN RAISE EXCEPTION 'API_V2_PAYMENT_IMMUTABLE'; END IF;
 IF NEW.status<>OLD.status AND NOT (
   (OLD.status='RESERVED' AND NEW.status IN ('PENDING','PAYMENT_REVIEW')) OR
   (OLD.status='PENDING' AND NEW.status IN ('PAID','PAYMENT_REVIEW'))
 ) THEN RAISE EXCEPTION 'API_V2_PAYMENT_ILLEGAL_TRANSITION'; END IF;
 IF NEW.cancellation_state='CONFIRMED' AND OLD.cancellation_state NOT IN ('REQUESTED','CONFIRMED') THEN
   RAISE EXCEPTION 'API_V2_CANCELLATION_UNVERIFIED';
 END IF;
 RETURN NEW;
END $$;

COMMIT;
