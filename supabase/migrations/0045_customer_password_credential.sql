BEGIN;

-- Customer password credential tracking.
-- Accounts are never presumed to have a password without explicit verification.
-- Passwords verified via login, established via registration, or updated via recovery set has_password = true.
ALTER TABLE customer_identities
  ADD COLUMN IF NOT EXISTS has_password boolean NOT NULL DEFAULT false;

ALTER TABLE customer_identities
  ADD COLUMN IF NOT EXISTS password_set_at timestamptz;

COMMIT;
