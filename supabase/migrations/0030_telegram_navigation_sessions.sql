BEGIN;

-- Only the current transient navigation anchor is stored. Message content,
-- credentials, payment payloads and fulfillment records never enter this table.
CREATE TABLE IF NOT EXISTS telegram_navigation_sessions (
  chat_id text PRIMARY KEY CHECK (chat_id ~ '^[1-9][0-9]{0,15}$'),
  owner_telegram_id text NOT NULL CHECK (owner_telegram_id ~ '^[1-9][0-9]{0,15}$'),
  message_id bigint NOT NULL CHECK (message_id > 0),
  message_kind text NOT NULL CHECK (message_kind IN ('TEXT', 'REPLY_HOME')),
  version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS telegram_navigation_sessions_owner_idx
  ON telegram_navigation_sessions(owner_telegram_id);

COMMIT;
