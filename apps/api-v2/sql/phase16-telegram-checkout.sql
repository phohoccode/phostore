BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE api_v2_telegram_checkout_quotes (
  chat_id text NOT NULL CHECK(chat_id ~ '^[1-9][0-9]{0,15}$'),
  owner_telegram_id text NOT NULL CHECK(owner_telegram_id=chat_id),
  quote_id uuid NOT NULL,
  quote_token text NOT NULL CHECK(length(quote_token) BETWEEN 40 AND 8192),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY(chat_id,owner_telegram_id)
);
ALTER TABLE api_v2_telegram_checkout_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_telegram_checkout_quotes FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_telegram_checkout_quotes FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_telegram_checkout_quotes FROM authenticated;
  END IF;
END $$;
COMMIT;
