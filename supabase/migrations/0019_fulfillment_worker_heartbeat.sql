BEGIN;
-- Separate forward migration: 0018 may already have been applied by an operator.
ALTER TABLE fulfillment_runtime_control ADD COLUMN IF NOT EXISTS worker_ready_until timestamptz;
COMMIT;
