# P02 — Catalog sync design

P02 reuses `categories`, `supplier_products`, `store_products`, `audit_logs`; it does not create parallel copies. Migration 0004 adds source freshness/availability/stock/fingerprint, shop version/sort/override timestamps, sync runs and wallet snapshots. Migration 0005 records the supplier cost last reviewed by an admin. Existing identities/FKs/prices remain intact. Money is PostgreSQL bigint and validated as safe integer VND at the boundary.

## Algorithm

1. Authenticate the Admin request or require explicit local operator CLI consent. Require the supplier key, fixed origin and `LIVE_READ_ONLY_CONSENT=true`. Missing configuration raises an error; runtime never uses mock fallback.
2. Acquire a dedicated PostgreSQL session advisory lock, keyed by catalog and current schema. All FULL/PARTIAL/PRODUCT/BALANCE operations serialize. The partial unique RUNNING index is a second guard. No transaction is held during HTTP.
3. Once the lock is acquired, any old RUNNING row is proven orphaned and marked FAILED/PROCESS_INTERRUPTED. Insert the run and actor audit event. Return 202 + ID; execution is asynchronous in the API process. CLI waits and returns a nonzero exit code if the recorded run fails.
4. Fetch categories and product pages with validated GET responses. Per-client start spacing defaults to 600 ms, max 100 records/page and 100 pages. A run has a total deadline and abort signal. Retry only network/timeout/429/5xx GET errors with bounded exponential delay + jitter; honor numeric Retry-After up to 60 seconds. Never retry 401/403 or parser failure. Production rate quota remains unknown.
5. Stage normalized records in bounded memory (default <=10,000 products), updating page/seen counters and heartbeat in the run table. Require stable total, matching page/limit, unique IDs and exact final total. Empty page before declared total, truncated scan or cap exhaustion fails the run. Unknown fields/account fields are dropped by parsers.
6. In one local DB transaction, upsert categories and supplier data; insert shop records only when absent (unpublished, no sale price). Existing shop name/description/price/publish/min-margin/version are untouched. Supplier raw metadata is an empty object. Persist only normalized catalog fields and SHA-256 fingerprint.
7. FULL only: establish a baseline on the first successful scan; subsequently mark missing source products unavailable, without deletion. Abort/rollback if the catalog is empty or missing share exceeds CATALOG_MAX_MISSING_BPS (default 20%). PARTIAL/PRODUCT runs never disable unseen products. Category availability follows the successful full union of endpoint categories and product category references.
8. Commit source changes and SUCCEEDED run state together. Failures retain page counters but set written=0 and preserve previous catalog. Store only a controlled error code; provider response/error messages never enter logs or run metadata. Release the advisory lock and connection. Last successful full timestamp comes from SUCCEEDED rows.

List responses lack descriptions. FULL/PARTIAL sync reads list records efficiently; existing supplier descriptions are preserved. PRODUCT sync performs GET detail and updates supplier description, without replacing the shop description. Admin API detail is a DB read; the admin can request a PRODUCT refresh and then re-read. This avoids an automatic N+1 burst of 500+ detail requests on every full scan.

Wallet sync is independent, uses only GET balance, strips account fields and appends a validated snapshot. Low-balance state compares the latest amount with the configured threshold. Errors preserve the last known amount and mark it stale. P02 has no wallet top-up, financial transaction import, alert messages to real users or automated fund movement.

## Pricing and safety

- Store publish is administrative intent; `effectiveSellable` separately requires a positive configured price, known cost/stock, active supplier, fresh source data, minimum margin and completed cost review. It does not activate checkout: `PAYMENT_RUNTIME_MODE=disabled` and `PURCHASE_RUNTIME_MODE=disabled` remain separate capabilities.
- Margin VND is sale minus cost; margin bps is truncated `(sale-cost)*10000/sale` using bigint arithmetic. Minimum is max(global floor, per-product floor). Losses remain negative.
- A cost rise above COST_INCREASE_HALT_BPS relative to last reviewed cost yields COST_INCREASE_REVIEW_REQUIRED and prevents effective selling. Sync never changes the shop price/publish flag. Admin pricing/publication edits must validate current cost; reviewed cost is audited. Repeated syncs cannot clear a pending review.
- Version checks + row locks serialize admin edits. A stale form receives 409. The supplier row is also locked while validating publication and writing the audit event; supplier updates cannot race that decision. Future checkout must independently recheck all source guards.

## Runtime and failure recovery

CLI, scheduler, migrations and tests require explicit LOCAL_DATABASE_URL/TEST_DATABASE_URL on loopback. API prefers that local override; otherwise its normal backend connection uses DATABASE_URL. No API startup migration or automatic sync occurs. Before pointing Admin operations at a remote DB, its migrations and rollout must be separately authorized. All executions in this phase used the local database. API readiness checks the actual catalog DB when catalog is configured. No remote migration/write was performed.

Runs are durable records; execution is process-local and does not claim exactly-once job completion. On process death, the connection releases its lock; the next trigger records PROCESS_INTERRUPTED and safely starts a fresh GET scan. No catalog changes happen until full staging succeeds. A killed run can remain RUNNING until the next trigger; heartbeat and timestamps let operators distinguish it from recent progress. An external transaction pooler must not be used for session advisory locking.

The production Worker reads `CATALOG_SYNC_INTERVAL_SECONDS` on every scheduler tick. It defaults to 900 seconds (15 minutes), persists that value when the durable setting has no `updated_by`, and leaves an owner-edited Admin value authoritative. `catalog:schedule:local -- --live-read-only` uses the same ENV value. A value of 0 still disables scheduling when explicitly configured; supported cadence values are 300, 600, 900, 1800 and 3600 seconds. In-process busy guard + DB lock prevent overlap across schedulers. SIGINT/SIGTERM clears the timer, aborts HTTP and drains active work. Choose freshness TTL intentionally: a 900-second interval with a 60-second TTL correctly becomes stale between runs.

## Access and rollback

New tables have RLS enabled, no public policies, PUBLIC/anon/authenticated privileges revoked. Catalog cost, balance, audit and source detail are admin-only. Runtime uses a backend DB connection; Supabase service-role key never reaches UI. No public catalog/mutation route is added in P02.

Migrations are additive and tested on local PostgreSQL, including isolated fresh schemas. Rollback strategy is application rollback with new columns/tables retained; destructive down migrations would lose sync/audit history and are not provided. Production rollout requires review and a separately authorized migration. The named indexes cover external identities, category/stock filtering, supplier name text-search, sync history and wallet freshness. Current exact derived-status list filtering is bounded to 10,000 candidates; larger queries return CATALOG_QUERY_TOO_BROAD and need a SQL read model before scale-up.
