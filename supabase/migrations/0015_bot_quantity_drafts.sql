BEGIN;
CREATE TABLE bot_quantity_drafts (
 owner_telegram_id text NOT NULL CHECK(owner_telegram_id ~ '^[0-9]{1,16}$'),
 chat_id text NOT NULL CHECK(chat_id=owner_telegram_id),
 token text NOT NULL UNIQUE CHECK(token ~ '^[A-Za-z0-9_-]{24}$'),
 product_token text NOT NULL CHECK(product_token ~ '^p[A-Za-z0-9_-]{18}$'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 stage text NOT NULL CHECK(stage IN ('QUANTITY','CUSTOM','CONFIRM')),
 quantity integer CHECK(quantity BETWEEN 1 AND 100),
 unit_price_vnd bigint CHECK(unit_price_vnd>0),
 stock_snapshot integer,
 version_snapshot integer,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 PRIMARY KEY(owner_telegram_id,chat_id)
);
CREATE INDEX bot_quantity_drafts_expiry_idx ON bot_quantity_drafts(expires_at);
ALTER TABLE bot_quantity_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bot_quantity_drafts FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON bot_quantity_drafts FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON bot_quantity_drafts FROM authenticated; END IF;
END $$;
COMMIT;
