BEGIN;

-- Balance snapshots are shared by every registered supplier. Historical
-- SUMISTORE rows remain valid while new sources use their uppercase supplier id.
ALTER TABLE catalog_sync_runs
  ADD COLUMN IF NOT EXISTS supplier_id text REFERENCES suppliers(id) ON DELETE RESTRICT;

ALTER TABLE supplier_balance_snapshots
  DROP CONSTRAINT IF EXISTS supplier_balance_snapshots_source_check;
ALTER TABLE supplier_balance_snapshots
  ADD CONSTRAINT supplier_balance_snapshots_source_check
  CHECK (source ~ '^[A-Z][A-Z0-9_-]{1,63}$');

CREATE INDEX IF NOT EXISTS catalog_balance_supplier_idx
  ON catalog_sync_runs(supplier_id,kind,started_at DESC);
CREATE INDEX IF NOT EXISTS balance_source_checked_idx
  ON supplier_balance_snapshots(source,checked_at DESC);

COMMIT;
