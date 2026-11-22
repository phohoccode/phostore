BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE api_v2_checkout_stock_reservations (
  intent_id uuid PRIMARY KEY REFERENCES api_v2_checkout_intents(id),
  store_product_id uuid NOT NULL,
  quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
  expires_at timestamptz NOT NULL,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(expires_at>created_at)
);
CREATE INDEX api_v2_checkout_stock_due_idx
  ON api_v2_checkout_stock_reservations(store_product_id,expires_at) WHERE released_at IS NULL;

CREATE FUNCTION api_v2_guard_checkout_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_STOCK_RESERVATION_IMMUTABLE'; END IF;
  IF TG_OP='INSERT' THEN
    IF NOT EXISTS (
      SELECT 1 FROM api_v2_checkout_intents i
      WHERE i.id=NEW.intent_id AND i.store_product_id=NEW.store_product_id AND i.quantity=NEW.quantity
    ) THEN RAISE EXCEPTION 'API_V2_STOCK_RESERVATION_MISMATCH'; END IF;
    RETURN NEW;
  END IF;
  IF ROW(OLD.intent_id,OLD.store_product_id,OLD.quantity,OLD.created_at)
     IS DISTINCT FROM ROW(NEW.intent_id,NEW.store_product_id,NEW.quantity,NEW.created_at)
     OR NEW.expires_at<OLD.expires_at OR OLD.released_at IS NOT NULL
  THEN RAISE EXCEPTION 'API_V2_STOCK_RESERVATION_IMMUTABLE'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_checkout_stock_guard BEFORE INSERT OR UPDATE OR DELETE
  ON api_v2_checkout_stock_reservations FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_stock();

INSERT INTO api_v2_checkout_stock_reservations(intent_id,store_product_id,quantity,expires_at)
SELECT i.id,i.store_product_id,i.quantity,COALESCE(p.expires_at,i.quote_expires_at)
FROM api_v2_checkout_intents i LEFT JOIN api_v2_payments p ON p.checkout_intent_id=i.id
WHERE COALESCE(p.expires_at,i.quote_expires_at)>clock_timestamp()
  AND (p.id IS NULL OR (p.status IN ('RESERVED','PENDING','PAID') AND p.cancellation_state<>'CONFIRMED'));

ALTER TABLE api_v2_checkout_stock_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_checkout_stock_reservations FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_checkout_stock_reservations FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_checkout_stock_reservations FROM authenticated;
  END IF;
END $$;
COMMIT;
