BEGIN;

-- Public catalog projection checks approval by aggregate_id/action. Keep JSON
-- metadata out of the index to avoid large index tuples and excess write cost.
-- For a large production audit table, build this same index CONCURRENTLY in an
-- approved window first, verify indisvalid, then apply this ledger migration.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
CREATE INDEX IF NOT EXISTS audit_logs_store_product_approval_idx
  ON audit_logs(aggregate_id)
  WHERE action = 'STORE_PRODUCT_UPDATED';

COMMIT;
