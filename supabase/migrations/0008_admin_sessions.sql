BEGIN;
CREATE TABLE admin_sessions (
  id_hash text PRIMARY KEY CHECK (id_hash ~ '^[A-Za-z0-9_-]{32,128}$'),
  auth_subject text NOT NULL,
  role text NOT NULL CHECK (role IN ('OWNER','ADMIN')),
  access_token_ciphertext text NOT NULL,
  refresh_token_ciphertext text NOT NULL,
  csrf_token_hash text NOT NULL CHECK (csrf_token_hash ~ '^[A-Za-z0-9_-]{32,128}$'),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE INDEX admin_sessions_expiry_idx ON admin_sessions(expires_at);
CREATE INDEX admin_sessions_subject_idx ON admin_sessions(auth_subject) WHERE revoked_at IS NULL;
ALTER TABLE admin_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin_sessions FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON admin_sessions FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON admin_sessions FROM authenticated; END IF;
END $$;
COMMIT;
