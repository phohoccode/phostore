BEGIN;

-- Keep the deployment ENV and the durable scheduler default aligned. A NULL
-- updated_by marks a deployment-managed row; owner-edited settings are left
-- untouched and remain authoritative over the ENV default.
UPDATE settings
SET value='{"seconds":900}'::jsonb,
    updated_at=now()
WHERE key='catalog_sync_interval_seconds'
  AND updated_by IS NULL
  AND value->>'seconds' IN ('0','300');

COMMIT;
