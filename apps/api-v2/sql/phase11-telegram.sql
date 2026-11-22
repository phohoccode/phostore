-- Native V2 Telegram webhook state. Apply manually after phase10 in staging.
-- The tables contain update identity and navigation state only.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE IF NOT EXISTS api_v2_telegram_updates (
  chat_id text NOT NULL CHECK(chat_id ~ '^-?[0-9]{1,20}$'),
  owner_telegram_id text NOT NULL CHECK(owner_telegram_id ~ '^[1-9][0-9]{0,15}$'),
  update_id bigint NOT NULL CHECK(update_id >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(chat_id, owner_telegram_id)
);
CREATE TABLE IF NOT EXISTS api_v2_telegram_sessions (
  chat_id text NOT NULL CHECK(chat_id ~ '^-?[0-9]{1,20}$'),
  owner_telegram_id text NOT NULL CHECK(owner_telegram_id ~ '^[1-9][0-9]{0,15}$'),
  screen_kind text NOT NULL CHECK(screen_kind IN ('HOME','CATALOG','ORDERS','SUPPORT')),
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(chat_id, owner_telegram_id)
);
ALTER TABLE api_v2_telegram_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_v2_telegram_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_telegram_updates,api_v2_telegram_sessions FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_telegram_updates,api_v2_telegram_sessions FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_telegram_updates,api_v2_telegram_sessions FROM authenticated;
  END IF;
END $$;
COMMIT;
