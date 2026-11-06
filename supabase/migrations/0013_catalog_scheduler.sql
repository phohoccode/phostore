BEGIN;

-- Durable catalog scheduling state. Existing explicit rows are preserved; a
-- new installation starts with the requested safe five-minute cadence.
ALTER TABLE catalog_sync_runs
  ADD COLUMN IF NOT EXISTS trigger_source text NOT NULL DEFAULT 'manual';
ALTER TABLE catalog_sync_runs
  DROP CONSTRAINT IF EXISTS catalog_sync_trigger_source;
ALTER TABLE catalog_sync_runs
  ADD CONSTRAINT catalog_sync_trigger_source
  CHECK (trigger_source IN ('manual','scheduled','startup'));
ALTER TABLE catalog_sync_runs ADD COLUMN inserted_count integer NOT NULL DEFAULT 0 CHECK(inserted_count>=0);
ALTER TABLE catalog_sync_runs ADD COLUMN updated_count integer NOT NULL DEFAULT 0 CHECK(updated_count>=0);
ALTER TABLE catalog_sync_runs ADD COLUMN unchanged_count integer NOT NULL DEFAULT 0 CHECK(unchanged_count>=0);
ALTER TABLE catalog_sync_runs ADD COLUMN failed_count integer NOT NULL DEFAULT 0 CHECK(failed_count>=0);

ALTER TABLE worker_jobs DROP CONSTRAINT IF EXISTS worker_jobs_kind_check;
ALTER TABLE worker_jobs ADD CONSTRAINT worker_jobs_kind_check CHECK(kind IN ('PURCHASE','DELIVERY','RECONCILIATION','CATALOG_SYNC'));
CREATE UNIQUE INDEX worker_jobs_one_catalog_sync ON worker_jobs((true)) WHERE kind='CATALOG_SYNC' AND state IN ('QUEUED','RUNNING');

INSERT INTO settings(key,value)
VALUES ('catalog_sync_interval_seconds', '{"seconds":300}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO settings(key,value)
VALUES ('catalog_sync_scheduler', '{"status":"UNKNOWN","lastHeartbeatAt":null,"nextRunAt":null,"lastError":null}'::jsonb)
ON CONFLICT (key) DO NOTHING;

COMMIT;
