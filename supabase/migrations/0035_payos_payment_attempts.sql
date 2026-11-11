BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE payment_intents DROP CONSTRAINT payment_intents_order_id_key;
ALTER TABLE payment_intents DROP CONSTRAINT payment_intents_idempotency_key_key;
ALTER TABLE payment_intents
  ADD COLUMN attempt_no integer NOT NULL DEFAULT 1 CHECK (attempt_no BETWEEN 1 AND 3),
  ADD COLUMN superseded_by uuid REFERENCES payment_intents(id) DEFERRABLE INITIALLY DEFERRED,
  ADD COLUMN supersedes_intent_id uuid UNIQUE REFERENCES payment_intents(id);
CREATE UNIQUE INDEX payment_intents_order_attempt_uidx ON payment_intents(order_id,attempt_no);
CREATE UNIQUE INDEX payment_intents_active_order_uidx ON payment_intents(order_id) WHERE superseded_by IS NULL;
CREATE UNIQUE INDEX payment_intents_active_idempotency_uidx ON payment_intents(idempotency_key) WHERE superseded_by IS NULL;

-- Preserve immutable identities and ensure an attempt chain cannot cross orders,
-- owners, merchants or checkout keys. Existing transition guards remain intact.
CREATE FUNCTION guard_payment_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous payment_intents;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF ROW(NEW.attempt_no,NEW.supersedes_intent_id) IS DISTINCT FROM ROW(OLD.attempt_no,OLD.supersedes_intent_id)
     OR (OLD.superseded_by IS NOT NULL AND NEW IS DISTINCT FROM OLD) THEN
   RAISE EXCEPTION 'PAYMENT_ATTEMPT_IMMUTABLE';
  END IF;
  IF NEW.superseded_by IS DISTINCT FROM OLD.superseded_by AND
    (NEW.status<>'FAILED' OR OLD.status<>'CREATE_UNKNOWN' OR OLD.create_outcome<>'ALREADY_EXISTS') THEN
   RAISE EXCEPTION 'PAYMENT_ATTEMPT_NOT_REISSUABLE';
  END IF;
 ELSE
  IF NEW.supersedes_intent_id IS NULL THEN
   IF NEW.attempt_no<>1 THEN RAISE EXCEPTION 'PAYMENT_ATTEMPT_CHAIN_INVALID'; END IF;
  ELSE
   SELECT * INTO previous FROM payment_intents WHERE id=NEW.supersedes_intent_id FOR UPDATE;
   IF previous.id IS NULL OR previous.superseded_by IS DISTINCT FROM NEW.id OR previous.status<>'FAILED'
      OR ROW(previous.order_id,previous.idempotency_key,previous.product_token,previous.mode,previous.sales_channel,previous.merchant_fingerprint)
         IS DISTINCT FROM ROW(NEW.order_id,NEW.idempotency_key,NEW.product_token,NEW.mode,NEW.sales_channel,NEW.merchant_fingerprint)
      OR NEW.attempt_no<>previous.attempt_no+1 THEN
    RAISE EXCEPTION 'PAYMENT_ATTEMPT_CHAIN_INVALID';
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payment_attempt_guard BEFORE INSERT OR UPDATE ON payment_intents FOR EACH ROW EXECUTE FUNCTION guard_payment_attempt();
COMMIT;
