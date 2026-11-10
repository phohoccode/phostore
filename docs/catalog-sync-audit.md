# Audit FULL Catalog Sync

## Call graph

`POST /admin/catalog/sync-runs` → `CatalogSync.start()` → durable `catalog_sync_runs` + `worker_jobs` enqueue → worker `claimJob()`/lease → `catalogJobHandler()` → `executeQueued()` → supplier categories/products pagination → one transaction with bounded category/product batches → finalize status → `COMMIT` → worker completes the lease → `GET /admin/catalog/sync-runs/:id` reads the durable row.

The API and worker both construct the runtime with `durable: true`. The local CLI remains direct/non-durable. Both use the single runtime `DATABASE_URL`; local integration tests use an isolated schema on the local PostgreSQL container.

The production Compose file now passes the same customer visibility thresholds to `api`/`worker`/`bot`: `SUPPLIER_DATA_MAX_AGE_SECONDS`, `MIN_GROSS_MARGIN_BPS`, and `COST_INCREASE_HALT_BPS`. It also passes `BOT_CATALOG_PAGE_SIZE` and `BOT_LOW_STOCK_THRESHOLD` to the bot. Previously, the bot fell back to the 60-second/default filters while Admin/API could use different `.env` values. This configuration mismatch can make a product appear published in Admin but disappear from Telegram; the affected VPS values have not yet been verified.

The QR failure had a separate production configuration mismatch. The Bot performs a live supplier preflight immediately before creating a payment, but `compose.production.yml` did not pass the Bot `LIVE_READ_ONLY_CONSENT` or `SUMISTORE_*` variables. The supplier factory therefore failed closed in the Bot process, returned `UNKNOWN` with reason `SUPPLIER_CONFIG_OR_CONSENT_MISSING`, and the payment engine correctly rejected the QR request as `SUPPLIER_STOCK_UNVERIFIED` before contacting payOS. The Bot service now receives the same six read-only supplier settings as API/Worker. This was reproduced locally by removing those variables: the preflight returned `UNKNOWN`, checkout made zero provider calls, and no database write occurred.

The customer repository already required an explicit title approval in `STORE_PRODUCT_UPDATED` audit metadata. The Admin repository now exposes this same gate as `TITLE_APPROVAL_REQUIRED` and rejects activation without approval, instead of accepting a publish-only edit that the bot would hide. Saving an explicitly reviewed title, including the same text, records approval transactionally. Existing price, margin, freshness, stock and preflight protections remain in force.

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

For the specific case where Admin shows a published row but Telegram does not, inspect the affected product with the following read-only query. Replace the three policy values with the **actual values inside the bot container**; the values below illustrate a 3,000-second freshness window and 10% thresholds. Do not change production thresholds just to make a product visible.

```sql
WITH policy(max_age_seconds,min_margin_bps,cost_increase_halt_bps) AS (
  VALUES (3000,1000,1000)
)
SELECT s.id,s.display_name,s.sellable,s.sale_price_vnd,p.cost_price_vnd,
       s.reviewed_cost_price_vnd,p.stock_status,p.stock_qty,p.supplier_active,
       now()-p.synced_at AS supplier_age,
       array_remove(ARRAY[
         CASE WHEN NOT s.sellable THEN 'NOT_PUBLISHED' END,
         CASE WHEN s.overrides_updated_at IS NULL OR NOT EXISTS (
           SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id
             AND a.action='STORE_PRODUCT_UPDATED'
             AND (a.metadata->'fields') ? 'title'
         ) THEN 'TITLE_APPROVAL_REQUIRED' END,
         CASE WHEN s.sale_price_vnd IS NULL THEN 'PRICE_REQUIRED' END,
         CASE WHEN p.cost_price_vnd IS NULL THEN 'COST_UNKNOWN' END,
         CASE WHEN p.stock_status='UNKNOWN' THEN 'STOCK_UNKNOWN' END,
         CASE WHEN p.stock_status='OUT_OF_STOCK' THEN 'OUT_OF_STOCK' END,
         CASE WHEN NOT p.supplier_active THEN 'SUPPLIER_UNAVAILABLE' END,
         CASE WHEN now()-p.synced_at > make_interval(secs=>policy.max_age_seconds)
           THEN 'SUPPLIER_DATA_STALE' END,
         CASE WHEN (s.sale_price_vnd-p.cost_price_vnd)::numeric*10000
                     < s.sale_price_vnd::numeric*greatest(s.margin_floor_bps,policy.min_margin_bps)
           THEN 'MARGIN_BELOW_MINIMUM' END,
         CASE WHEN p.cost_price_vnd>s.reviewed_cost_price_vnd
                   AND (p.cost_price_vnd-s.reviewed_cost_price_vnd)::numeric*10000
                     > s.reviewed_cost_price_vnd::numeric*policy.cost_increase_halt_bps
           THEN 'COST_INCREASE_REVIEW_REQUIRED' END,
         CASE WHEN p.availability_checked_at>=p.synced_at
                   AND p.availability_status<>'AVAILABLE'
           THEN 'PREFLIGHT_'||p.availability_status END
       ],NULL) AS blocked_reasons
FROM store_products s
JOIN supplier_products p ON p.id=s.supplier_product_id
CROSS JOIN policy
WHERE s.display_name ILIKE '%CHAT GPT PLUS JSON CODEX%'
   OR p.name ILIKE '%CHAT GPT PLUS JSON CODEX%'
ORDER BY s.id;
```

Telegram also requires a valid price, positive stock, fresh supplier data, supplier active status, approved title and a margin above the configured floor. Admin and Bot must use the same `SUPPLIER_DATA_MAX_AGE_SECONDS`, `MIN_GROSS_MARGIN_BPS`, and `COST_INCREASE_HALT_BPS` values.

An empty `blocked_reasons` array means that the persisted row passes these gates at query time, provided the policy values match the runtime. Check the database target and consumer bot identity if it is still absent. If title approval is missing, review the product in Admin, save its display name, and enable selling. If the data is stale, resolve the sync failure and refresh supplier data. Reopen `/products` after deployment/repair; an old Telegram message is not refreshed automatically.

## Deploy/rollback guardrails

On the VPS, use the existing release procedure to select the new immutable `SUMISTORE_RELEASE` and keep the current production environment and Supabase CA file. Validate and build all changed services before recreating them. Include `admin` so that the new validation message is deployed:

```bash
docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot config --quiet
docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot build api admin worker bot
docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot up -d --no-deps api admin worker bot
docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot ps
docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot logs --since=5m bot worker
```

The bot's `database_ready` startup event includes the parsed `catalogVisibility` settings. Compare only these allowlisted environment values across containers (this command does not print database URLs, credentials or all container environment variables):

```bash
for service in api worker bot; do
  printf '%s: ' "$service"
  docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot exec -T "$service" node -e 'const keys=["SUPPLIER_DATA_MAX_AGE_SECONDS","MIN_GROSS_MARGIN_BPS","COST_INCREASE_HALT_BPS"]; console.log(JSON.stringify(Object.fromEntries(keys.map(k=>[k,process.env[k]??"unset"]))))'
done
```

Do not restart the Docker daemon or shared proxy. If verification fails, select the previous release tag and recreate the same four services with `up -d --no-deps --no-build` and the same compose files/CA mount. Do not rebuild the old tag from the new checkout. No catalog migration is required for this visibility change. `compose.shared-proxy.yml` is maintained on the VPS and is absent from this checkout, so the complete merged production stack must be validated there.
