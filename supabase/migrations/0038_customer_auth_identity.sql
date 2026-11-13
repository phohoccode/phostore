BEGIN;

-- Customer identity is separate from both Supabase Auth subjects and the
-- numeric Telegram Bot identity. No existing order/payment row is rewritten.
CREATE TABLE customer_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('SUPABASE','TELEGRAM_OIDC','TELEGRAM_BOT')),
  provider_subject text NOT NULL CHECK (length(provider_subject) BETWEEN 1 AND 320),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_subject)
);
CREATE INDEX customer_identities_customer_idx ON customer_identities(customer_id, provider);

-- Preserve the Bot's existing stable numeric identity without changing any
-- customer or order ownership. This is an idempotent compatibility backfill;
-- OIDC subjects are stored separately and are never inferred from this value.
INSERT INTO customer_identities(customer_id, provider, provider_subject, verified_at)
SELECT c.id, 'TELEGRAM_BOT', c.telegram_user_id, now()
FROM customers c
WHERE c.telegram_user_id IS NOT NULL
ON CONFLICT (provider, provider_subject) DO NOTHING;

CREATE TABLE customer_auth_sessions (
  session_hash text PRIMARY KEY CHECK(session_hash ~ '^[a-f0-9]{64}$'),
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  auth_subject text NOT NULL,
  access_token_ciphertext text NOT NULL,
  refresh_token_ciphertext text NOT NULL,
  csrf_token_hash text NOT NULL CHECK(csrf_token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE INDEX customer_auth_sessions_expiry_idx ON customer_auth_sessions(expires_at);
CREATE INDEX customer_auth_sessions_customer_idx ON customer_auth_sessions(customer_id) WHERE revoked_at IS NULL;

CREATE TABLE customer_auth_states (
  state_hash text PRIMARY KEY CHECK(state_hash ~ '^[a-f0-9]{64}$'),
  provider text NOT NULL CHECK(provider IN ('TELEGRAM_OIDC','RECOVERY','SIGNUP')),
  code_verifier_ciphertext text,
  nonce_hash text CHECK(nonce_hash IS NULL OR nonce_hash ~ '^[a-f0-9]{64}$'),
  customer_id uuid REFERENCES customers(id) ON DELETE CASCADE,
  next_path text NOT NULL CHECK(next_path ~ '^/'),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_auth_states_expiry_idx ON customer_auth_states(expires_at);

CREATE TABLE customer_identity_link_challenges (
  token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  telegram_user_id text,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (telegram_user_id IS NULL OR telegram_user_id ~ '^[0-9]{1,30}$')
);
CREATE INDEX customer_identity_link_challenges_expiry_idx ON customer_identity_link_challenges(expires_at);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['customer_identities','customer_auth_sessions','customer_auth_states','customer_identity_link_challenges'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS customer_identities_updated_at ON customer_identities;
CREATE TRIGGER customer_identities_updated_at BEFORE UPDATE ON customer_identities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
