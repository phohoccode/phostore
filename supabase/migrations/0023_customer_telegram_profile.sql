BEGIN;
-- Nullable observed metadata only; no reconstruction of historical identities.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS telegram_username text
  CHECK(telegram_username IS NULL OR telegram_username ~ '^[A-Za-z0-9_]{1,32}$');
ALTER TABLE customers ADD COLUMN IF NOT EXISTS telegram_first_name text
  CHECK(telegram_first_name IS NULL OR length(telegram_first_name) BETWEEN 1 AND 128);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS telegram_last_name text
  CHECK(telegram_last_name IS NULL OR length(telegram_last_name) BETWEEN 1 AND 128);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS telegram_profile_updated_at timestamptz;
COMMIT;
