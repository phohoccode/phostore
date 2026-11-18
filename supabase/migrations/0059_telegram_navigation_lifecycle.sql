BEGIN;

-- Old anchors were not role-classified and may point at order links/instructions.
-- Detach them without deleting their Telegram messages.
ALTER TABLE telegram_navigation_sessions
  DROP CONSTRAINT telegram_navigation_sessions_pkey,
  ADD COLUMN message_thread_id bigint NOT NULL DEFAULT 0 CHECK (message_thread_id >= 0),
  ADD COLUMN screen_kind text NOT NULL DEFAULT 'LEGACY',
  ADD COLUMN active boolean NOT NULL DEFAULT false,
  ADD COLUMN keyboard_installed boolean NOT NULL DEFAULT false,
  ADD PRIMARY KEY (chat_id, owner_telegram_id, message_thread_id);

-- Identity only, never text, callback payloads, credentials or order/payment data.
CREATE TABLE telegram_navigation_messages (
  chat_id text NOT NULL,
  owner_telegram_id text NOT NULL,
  message_thread_id bigint NOT NULL DEFAULT 0,
  message_id bigint NOT NULL CHECK (message_id > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, owner_telegram_id, message_thread_id, message_id)
);

CREATE TABLE telegram_navigation_updates (
  chat_id text NOT NULL,
  owner_telegram_id text NOT NULL,
  message_thread_id bigint NOT NULL DEFAULT 0,
  update_id bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, owner_telegram_id, message_thread_id)
);

COMMIT;
