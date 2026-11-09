# Audit FULL Catalog Sync

## Call graph

`POST /admin/catalog/sync-runs` → `CatalogSync.start()` → durable `catalog_sync_runs` + `worker_jobs` enqueue → worker `claimJob()`/lease → `catalogJobHandler()` → `executeQueued()` → supplier categories/products pagination → one transaction with bounded category/product batches → finalize status → `COMMIT` → worker completes the lease → `GET /admin/catalog/sync-runs/:id` reads the durable row.

The API and worker both construct the runtime with `durable: true`. The local CLI remains direct/non-durable. Both use the single runtime `DATABASE_URL`; local integration tests use an isolated schema on the local PostgreSQL container.

## Evidence and changes

The previous persist path performed one fingerprint `SELECT`, one supplier upsert and one store insert per product, plus one category statement per category. Running the `HEAD` implementation against the same isolated PostgreSQL fixture measured 1,712 client round trips for 527 products and 111 categories. This is a local before measurement, not a claim about the VPS.

The checked-in schema already has unique indexes for `supplier_product_id` and `supplier_category_id`, the supplier category/status and search indexes, the store-product uniqueness constraint, and the worker/catalog singleton indexes. A local `EXPLAIN` confirms the batch fingerprint lookup uses `supplier_products_supplier_product_id_key`; the category lookup is a small sequential scan because the local table is tiny. No migration was added without production-size plan evidence.

The new path uses parameterized `jsonb_to_recordset` batches, locks existing supplier rows while computing fingerprint counters, and inserts missing store rows without touching existing shop overrides. Categories and products are written before the same FULL-snapshot guards run, so rollback remains atomic. `SET LOCAL statement_timeout` and `lock_timeout` are derived from the remaining job deadline and do not leak through a Session Pooler connection.

Operational logs are bounded JSON events for supplier phases, pagination, batch persistence, finalize/commit/rollback, timeout versus shutdown, queue claims and terminal worker status. They contain IDs and counts only; no credentials or payloads. Database cancellation is reported as `DB_STATEMENT_TIMEOUT` or `DB_LOCK_TIMEOUT`; a failed status update retries through another pool connection, while an ambiguous commit first re-reads the durable run row to avoid replaying a committed snapshot.

## Reproducible local benchmark

Run against the local Docker PostgreSQL only:

```powershell
pnpm --filter @sumistore/catalog benchmark
# Optional pooler-RTT simulation (local DB only)
$env:CATALOG_BENCHMARK_RTT_MS=75; pnpm --filter @sumistore/catalog benchmark
```

The benchmark creates an isolated schema with 111 categories and 527 products, reports elapsed time, heap use, SQL client round trips and counters, then drops the schema. A representative current run produced `SUCCEEDED`, `inserted_count=527`, `pages=6`, `queryCount=29`, `elapsedMs=122`, versus the old run's 1,712 round trips and 1,218 ms on the same local database. `CATALOG_BENCHMARK_RTT_MS` delays each measured client query and reports the old RTT-only estimate; it is a controlled local sensitivity test, not a VPS/Supabase measurement.

## VPS verification (read-only)

After deployment, correlate one `runId` and `jobId` in worker logs and verify terminal state:

```sql
SELECT id,kind,status,error_code,pages,products_seen,products_written,
       categories_seen,inserted_count,updated_count,unchanged_count,
       started_at,completed_at,duration_ms
FROM catalog_sync_runs
WHERE id = '<run-id>';

SELECT id,kind,state,attempts,last_error_code,lease_expires_at,updated_at
FROM worker_jobs
WHERE kind='CATALOG_SYNC'
ORDER BY created_at DESC
LIMIT 10;

SELECT pid,wait_event_type,wait_event,query_start,now()-query_start AS age
FROM pg_stat_activity
WHERE datname=current_database() AND state<>'idle'
  AND (query ILIKE '%supplier_products%' OR query ILIKE '%catalog_sync_runs%');
```

Look for `supplier.categories`, `supplier.products`, `db.persist.categories`, `db.persist.products`, `db.finalize`, `commit` or `rollback` events. A deadline is recorded as `SYNC_TIMEOUT`; process shutdown remains `SYNC_ABORTED`.

## Deploy/rollback guardrails

Build and deploy the existing stack while preserving the Supabase CA mount and shared proxy:

```powershell
pnpm build
docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot up -d --build api worker bot
```

Do not restart the Docker daemon or shared proxy. If verification fails, redeploy the previous image/tag with the same compose files; no catalog migration is required for this change.
