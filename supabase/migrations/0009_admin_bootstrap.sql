BEGIN;

ALTER TABLE admin_users
  ADD COLUMN IF NOT EXISTS bootstrap_instance_id text,
  ADD COLUMN IF NOT EXISTS bootstrap_email text;

CREATE UNIQUE INDEX IF NOT EXISTS admin_users_bootstrap_instance_uidx
  ON admin_users(bootstrap_instance_id)
  WHERE bootstrap_instance_id IS NOT NULL;

COMMIT;
