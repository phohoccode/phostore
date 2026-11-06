BEGIN;
CREATE TABLE customer_order_links (
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 order_id uuid NOT NULL REFERENCES orders(id), customer_id uuid NOT NULL REFERENCES customers(id),
 owner_telegram text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL, consumed_at timestamptz, revoked_at timestamptz
);
CREATE UNIQUE INDEX customer_order_active_link ON customer_order_links(order_id) WHERE consumed_at IS NULL AND revoked_at IS NULL;
CREATE TABLE customer_web_sessions (
 session_hash text PRIMARY KEY CHECK(session_hash ~ '^[a-f0-9]{64}$'),
 customer_id uuid NOT NULL REFERENCES customers(id), owner_telegram text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE TABLE customer_order_grants (
 session_hash text NOT NULL REFERENCES customer_web_sessions(session_hash) ON DELETE CASCADE,
 order_id uuid NOT NULL REFERENCES orders(id), PRIMARY KEY(session_hash,order_id)
);
CREATE TABLE customer_access_rates (
 bucket text PRIMARY KEY, window_start timestamptz NOT NULL DEFAULT now(), hits integer NOT NULL CHECK(hits>0)
);
CREATE INDEX customer_order_links_expiry ON customer_order_links(expires_at);
CREATE INDEX customer_web_sessions_expiry ON customer_web_sessions(expires_at);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['customer_order_links','customer_web_sessions','customer_order_grants','customer_access_rates'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
COMMIT;
