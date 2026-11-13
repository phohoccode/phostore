BEGIN;

-- Google is a first-party Supabase Auth identity. Keep it separate from the
-- Supabase user UUID and from the Telegram OIDC/Bot identities.
ALTER TABLE customer_identities
  DROP CONSTRAINT IF EXISTS customer_identities_provider_check;
ALTER TABLE customer_identities
  ADD CONSTRAINT customer_identities_provider_check
  CHECK (provider IN ('SUPABASE','GOOGLE','TELEGRAM_OIDC','TELEGRAM_BOT'));

COMMIT;
