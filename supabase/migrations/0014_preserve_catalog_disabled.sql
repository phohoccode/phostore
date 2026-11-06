BEGIN;

-- 0013 introduced a safe five-minute default for a fresh installation. An
-- existing installation has no durable record of its former ENV-only choice.
-- Conservatively keep existing catalogs opt-in and record this migration;
-- never overwrite an owner-saved setting. Fresh installs retain 300 seconds.
-- Only history older than the seeded setting identifies a legacy catalog.
UPDATE settings
SET value='{"seconds":0}'::jsonb, updated_at=now()
WHERE key='catalog_sync_interval_seconds'
  AND updated_by IS NULL
  AND value->>'seconds'='300'
  AND EXISTS (
    SELECT 1 FROM catalog_sync_runs
    WHERE started_at < settings.updated_at
  );

COMMIT;
