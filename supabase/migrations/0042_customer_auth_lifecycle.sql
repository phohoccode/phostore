BEGIN;

-- Web session expiry is absolute; provider access tokens expire independently.
ALTER TABLE customer_auth_sessions ADD COLUMN access_expires_at timestamptz;
-- Legacy sessions are refreshed on their next read, rather than assuming their
-- access token remains valid until the configured web-session deadline.
UPDATE customer_auth_sessions SET access_expires_at=created_at;
ALTER TABLE customer_auth_sessions ALTER COLUMN access_expires_at SET NOT NULL;
ALTER TABLE customer_auth_sessions ALTER COLUMN access_expires_at SET DEFAULT now();

ALTER TABLE customer_auth_states DROP CONSTRAINT customer_auth_states_provider_check;
ALTER TABLE customer_auth_states ADD CONSTRAINT customer_auth_states_provider_check
  CHECK(provider IN ('TELEGRAM_OIDC','GOOGLE','RECOVERY','SIGNUP'));
ALTER TABLE customer_auth_states ADD COLUMN session_hash text;

CREATE INDEX orders_customer_created_id_idx ON orders(customer_id,created_at DESC,id DESC);
CREATE INDEX customer_access_rates_window_idx ON customer_access_rates(window_start);

COMMIT;
