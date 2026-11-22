-- Durable Telegram delivery acknowledgements for sealed V2 purchases.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE api_v2_checkout_intents ADD COLUMN delivery_metadata_snapshot jsonb NOT NULL DEFAULT '{}'
  CHECK(jsonb_typeof(delivery_metadata_snapshot)='object');

CREATE TABLE api_v2_telegram_delivery_parts (
  purchase_id uuid NOT NULL REFERENCES api_v2_supplier_purchases(id),
  delivery_id uuid NOT NULL REFERENCES api_v2_delivery_records(id),
  recipient text NOT NULL CHECK(recipient ~ '^[1-9][0-9]{0,15}$'),
  part_no integer NOT NULL CHECK(part_no BETWEEN 1 AND 12),
  part_kind text NOT NULL CHECK(part_kind IN ('PRODUCT_INFO_MESSAGE','CREDENTIAL_ZIP_DOCUMENT')),
  part_hash text NOT NULL CHECK(part_hash ~ '^[a-f0-9]{64}$'),
  state text NOT NULL DEFAULT 'QUEUED' CHECK(state IN ('QUEUED','SENDING','SENT','FAILED','UNKNOWN')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  dispatch_started_at timestamptz,
  telegram_message_id bigint CHECK(telegram_message_id>0),
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((lease_token IS NULL)=(lease_until IS NULL)),
  CHECK((state='SENDING')=(lease_token IS NOT NULL)),
  CHECK((state='SENT')=(telegram_message_id IS NOT NULL)),
  CHECK((state IN ('SENDING','SENT','UNKNOWN'))=(dispatch_started_at IS NOT NULL)),
  PRIMARY KEY(purchase_id,part_no)
);
CREATE UNIQUE INDEX api_v2_telegram_delivery_document_idx
  ON api_v2_telegram_delivery_parts(purchase_id) WHERE part_kind='CREDENTIAL_ZIP_DOCUMENT';
CREATE INDEX api_v2_telegram_delivery_expired_idx
  ON api_v2_telegram_delivery_parts(lease_until) WHERE state='SENDING';

CREATE FUNCTION api_v2_guard_telegram_delivery_part() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_DELIVERY_PART_IMMUTABLE'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.state<>'QUEUED' OR NEW.attempts<>0 OR NOT EXISTS(
      SELECT 1 FROM api_v2_supplier_purchases p
      JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id AND q.customer_id=p.customer_id
      JOIN api_v2_delivery_records d ON d.purchase_id=p.id AND d.event_key=p.confirmed_event_key
      WHERE p.id=NEW.purchase_id AND d.id=NEW.delivery_id AND p.state='CONFIRMED'
        AND NOT p.needs_review AND q.owner_telegram_snapshot=NEW.recipient
    ) THEN RAISE EXCEPTION 'API_V2_DELIVERY_PART_BINDING_INVALID'; END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.purchase_id,NEW.delivery_id,NEW.recipient,NEW.part_no,NEW.part_kind,NEW.part_hash)
       IS DISTINCT FROM ROW(OLD.purchase_id,OLD.delivery_id,OLD.recipient,OLD.part_no,OLD.part_kind,OLD.part_hash)
     OR NOT (
       (OLD.state='QUEUED' AND NEW.state='SENDING' AND NEW.attempts=OLD.attempts+1)
       OR (OLD.state='QUEUED' AND NEW.state='FAILED' AND NEW.attempts=OLD.attempts)
       OR (OLD.state='SENDING' AND NEW.attempts=OLD.attempts AND (
         (NEW.state IN ('SENT','UNKNOWN') AND NEW.dispatch_started_at=OLD.dispatch_started_at)
         OR NEW.state='FAILED'
         OR (NEW.state='QUEUED' AND NEW.last_error='RATE_LIMITED' AND OLD.attempts<3)
       ))
       OR (OLD.state='FAILED' AND OLD.last_error IN ('BOT_BLOCKED','USER_UNAVAILABLE','RATE_LIMITED','AUTH_ERROR')
         AND NEW.state='QUEUED' AND NEW.attempts=OLD.attempts)
     )
  THEN RAISE EXCEPTION 'API_V2_DELIVERY_PART_ILLEGAL_TRANSITION'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_telegram_delivery_part_guard BEFORE INSERT OR UPDATE OR DELETE
  ON api_v2_telegram_delivery_parts FOR EACH ROW EXECUTE FUNCTION api_v2_guard_telegram_delivery_part();
ALTER TABLE api_v2_telegram_delivery_parts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_telegram_delivery_parts FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_telegram_delivery_parts FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_telegram_delivery_parts FROM authenticated;
  END IF;
END $$;
COMMIT;
