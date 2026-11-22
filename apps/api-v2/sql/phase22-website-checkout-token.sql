-- Owner-scoped public checkout references, created only after payment reservation.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE api_v2_payments ADD COLUMN mode text NOT NULL DEFAULT 'TEST' CHECK(mode IN ('TEST','LIVE'));
CREATE FUNCTION api_v2_guard_payment_mode() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.mode IS DISTINCT FROM OLD.mode THEN RAISE EXCEPTION 'API_V2_PAYMENT_MODE_IMMUTABLE'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_payment_mode_guard BEFORE UPDATE OF mode
  ON api_v2_payments FOR EACH ROW EXECUTE FUNCTION api_v2_guard_payment_mode();

CREATE TABLE api_v2_website_checkout_tokens (
  payment_id uuid PRIMARY KEY REFERENCES api_v2_payments(id),
  token text NOT NULL UNIQUE CHECK(token ~ '^[A-Za-z0-9_-]{24}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION api_v2_guard_website_checkout_token_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM api_v2_payments p
    JOIN api_v2_checkout_intents c ON c.id=p.checkout_intent_id AND c.customer_id=p.customer_id
    WHERE p.id=NEW.payment_id AND p.owner='API_V2' AND c.owner_telegram_snapshot IS NULL
  ) THEN RAISE EXCEPTION 'API_V2_WEBSITE_CHECKOUT_TOKEN_BINDING_INVALID'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_website_checkout_token_binding BEFORE INSERT
  ON api_v2_website_checkout_tokens FOR EACH ROW EXECUTE FUNCTION api_v2_guard_website_checkout_token_insert();
CREATE TRIGGER api_v2_website_checkout_token_immutable BEFORE UPDATE OR DELETE
  ON api_v2_website_checkout_tokens FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent();
ALTER TABLE api_v2_website_checkout_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_website_checkout_tokens FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_website_checkout_tokens FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_website_checkout_tokens FROM authenticated;
  END IF;
END $$;
COMMIT;
