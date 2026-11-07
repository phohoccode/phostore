# P13 — Supplier wallet root cause

## Audit before implementation (2026-11-07 ICT)

The reported DTO was reproduced against the configured local PostgreSQL: **zero supplier balance snapshots and zero BALANCE sync runs**. `repository.wallet()` returned `supplierBalanceVnd:null`, `supplierBalanceCheckedAt:null`, `isLowBalance:null`, `freshness:UNKNOWN`, `lastErrorCode:null`. No balance request had been attempted/persisted, so there was no error to report. This is distinct from a successful provider response containing zero.

The source confirms a disconnected refresh action:

1. `apps/admin/src/app/wallet/page.tsx`: both initial load and “Kiểm tra lại số dư” call `fetchWallet()`.
2. `apps/admin/src/lib/admin-data-provider.ts:getSupplierWallet`: only GET `supplier/wallet`, with `no-store`.
3. `apps/admin/src/app/api/admin/[...path]/route.ts`: authenticates the server session and forwards to `AdminServerClient.getWallet()`.
4. `packages/admin-server/src/index.ts:getWallet`: bearer-authenticated GET `/admin/supplier/wallet`.
5. `apps/api/src/catalog-routes.ts`: only calls `repository.wallet()`.
6. `packages/catalog/src/repository.ts:wallet`: reads PostgreSQL snapshots and latest BALANCE run. It does not contact SumiStore.

An existing BALANCE path does exist: POST `/admin/catalog/sync-runs` → `CatalogSync.start({kind:'BALANCE'})` → durable `CATALOG_SYNC` worker job → `LiveCatalogSource.balance()` → `SumistoreClient.balance()` → GET `/api/partner/v1/balance` → `parseBalance()` → transaction inserting `supplier_balance_snapshots` and completing the sync run. The wallet button never invokes it. The current DB-backed worker scheduler enqueues FULL catalog runs, not BALANCE runs. Successful product sync therefore does not verify the wallet.

## Configuration and transport evidence

- Node API/Admin/Bot/Worker processes were observed from this workspace using `tsx watch src/index.ts` / `next dev`, listening on 3001/3000; PostgreSQL listens on loopback 54329. No Docker app rebuild is needed. Workspace libraries resolve `dist`, so rebuilding changed libraries is needed.
- A read-only config inspection using the workspace loader found development mode, approved supplier origin, partner key present, explicit read consent true, timeout 10000 ms, retries 0, freshness TTL 3000 seconds and an enabled supplier client/sync capability. No credential values or account identifiers are included here.
- API and Worker call `loadEnvFile()` then `createCatalogRuntime(process.env)`. Root `.env` is loaded with `override:false`; inherited process variables take priority. A newly created diagnostic process alone cannot prove every inherited variable in already-running processes. The final browser refresh must prove the serving API's effective configuration works.
- Authentication is `SUMISTORE_PARTNER_API_KEY` → server-only `X-Partner-API-Key`, fixed `https://sumistore.me`. `SUMISTORE_BASE_URL` must match that origin. The existing contract document `docs/API_INTEGRATION.md` separates Partner v1 from the Tele API's `X-Tele-API-ID`; no random header or alternative secret is tried.
- The independent test-tool screenshot masks its credential and mixes Tele/Partner labels. Its exact credential, account and effective header cannot be compared from the screenshot. Its HTTP 200 is evidence for that tool only.

## Validation, storage and security

`parseBalance()` already reads `data.balance` as a nonnegative safe integer in VND; numeric zero is valid. The repository and card use explicit null checks. There is no observed `0 → null` parsing bug. The balance envelope previously accepted any string `code`, which should be constrained to the observed `PARTNER_BALANCE_OK` contract.

Migration `0004_catalog.sql` already stores immutable balance snapshots with `checked_at`, source `SUMISTORE`, threshold, generated low-balance flag and `sync_run_id`. The linked run contains actor, status, safe error and timestamps; requested syncs have audit rows. Existing atomic success persistence and retained snapshots on failure can be reused without a migration. `recentTransactions:[]` is honest: the balance endpoint is not a ledger.

Secondary UI issue: the page copies `lastErrorCode` into a note, but does not select the error display state for DTOs marked STALE/UNKNOWN. A failed refresh must retain the last verified amount/time and show a short error. The unknown `isLowBalance:null` must remain null rather than being normalized to false in the view model.

## Minimal repair

Reuse `CatalogSync`'s BALANCE executor for a bounded, synchronous Admin refresh, guarded by its existing database advisory lock and a short cross-process cooldown. Keep GET snapshot reads side-effect free. Add an authenticated POST refresh through the normal BFF mutation guard (session, Origin, CSRF) and server client; never retry this POST. Return success only after a valid upstream GET and committed snapshot; upstream failures return a non-2xx safe error and preserve the snapshot. The UI performs one POST per click, keeps the card visible while loading, and rereads the snapshot only after failure to reflect its persisted error. No client polling or worker dependency for manual refresh.

## Session evidence

The supplied image shows failed session requests without their HTTP status or failure reason. It cannot establish 401, 403, 5xx or cancellation. The current auth provider has an abortable startup probe (React Strict Mode cleanup can cancel one development request), a bounded timeout and explicit retry; wallet GET succeeding with the unverified DTO proves the null state is not itself an auth rejection. Browser evidence and exact observed statuses are recorded in the QA report; no auth guard is removed.

## Implemented changes

- `packages/catalog/src/sync.ts`: added a manual BALANCE executor that uses the existing advisory lock, worker-job conflict check, 10-second database cooldown, audit row, atomic snapshot transaction and safe failure status. It never calls the purchase path.
- `apps/api/src/catalog-routes.ts`: added authenticated POST `/admin/supplier/wallet/refresh`; it returns the committed DTO only after a valid read and sends `cache-control: no-store`.
- `packages/admin-server/src/index.ts`, `apps/admin/src/app/api/admin/[...path]/route.ts`, and `apps/admin/src/lib/admin-data-provider.ts`: forwarded that POST through the existing server session and CSRF/Origin guard. The browser never receives supplier credentials.
- `apps/admin/src/app/wallet/page.tsx`, `apps/admin/src/lib/supplier-wallet.ts`, and `WalletBalanceCard.tsx`: one-click refresh with loading suppression, explicit `0` rendering, timestamp/freshness mapping, retained stale value and short allowlisted error text. No polling or layout redesign was added.
- `packages/sumistore/src/schema.ts`: the balance envelope now requires `success:true`, `code:'PARTNER_BALANCE_OK'`, VND and a safe nonnegative integer. `0` remains valid.
- No migration or ENV variable was needed. Existing `supplier_balance_snapshots`, `catalog_sync_runs`, `DATABASE_URL`, `SUMISTORE_PARTNER_API_KEY`, `SUMISTORE_BASE_URL` and `LIVE_READ_ONLY_CONSENT` are reused.

## Final line references

| Step | Current source |
|---|---|
| Button → one refresh request | `apps/admin/src/app/wallet/page.tsx:44`, binding at `:103` |
| Wait for session before snapshot load | `apps/admin/src/app/wallet/page.tsx:71` |
| Browser POST / GET snapshot | `apps/admin/src/lib/admin-data-provider.ts:332` / `:329` |
| Session/Origin/CSRF check → BFF refresh dispatch | `apps/admin/src/app/api/admin/[...path]/route.ts:445`, `:456` |
| Session mutation guard implementation | `packages/admin-server/src/session.ts:253` |
| Server bearer-authenticated refresh, 30s timeout, no POST retry | `packages/admin-server/src/index.ts:366`; request transport at `:233` |
| Backend role verification | `apps/api/src/server.ts:214` |
| Fastify refresh route / existing snapshot route | `apps/api/src/catalog-routes.ts:113` / `:109` |
| Manual executor, cross-runtime lock/cooldown | `packages/catalog/src/sync.ts:189` |
| Supplier GET and atomic balance insert | `packages/catalog/src/sync.ts:270`, `:277` |
| Balance endpoint / actual authentication header | `packages/sumistore/src/index.ts:228`, `:180` |
| Normalized adapter / validated envelope | `packages/sumistore/src/schema.ts:121`, `:99` |
| Snapshot DTO, TTL and persisted error | `packages/catalog/src/repository.ts:309` |
| DTO → null-safe view / visible money | `apps/admin/src/lib/supplier-wallet.ts:5`; `apps/admin/src/components/WalletBalanceCard.tsx:150` |
| Timestamp timezone | `apps/admin/src/lib/formatters.ts:70` |
| Existing snapshot schema / actor linkage | `supabase/migrations/0004_catalog.sql:34`, `:24` |
| DB-backed worker only schedules FULL | `apps/worker/src/catalog-scheduler.ts:86` |

```mermaid
flowchart TD
    A[Admin refresh click] --> B[Next component: pending guard]
    B --> C[POST BFF supplier/wallet/refresh]
    C --> D[HttpOnly session + Origin + CSRF]
    D --> E[Server client: bearer POST, no retry]
    E --> F[Fastify Admin role guard]
    F --> G[CatalogSync.refreshBalance]
    G --> H[Postgres advisory lock + cooldown + audit]
    H --> I[Shared SumistoreClient GET balance]
    I --> J[Validate success/code/VND/safe integer]
    J --> K[Atomic snapshot + SUCCEEDED run]
    K --> L[Repository DTO]
    L --> M[UI amount, ICT timestamp, freshness]
    J -->|invalid or upstream error| N[FAILED run; preserve old snapshot]
    N --> O[Non-2xx safe error]
    O --> P[One snapshot read + concise error]
    P --> M
```

## Final live confirmation and limits

The serving API successfully completed the new refresh route and returned validated `0` at `2026-11-07T04:32:48.362Z`. Browser reload read the same persisted DTO. During the audit another manual BALANCE run appeared in the shared runtime, returning `10000` at `2026-11-07T04:35:41.046Z`; its initiator was not established by this agent's network capture. The subsequent snapshot GET and UI agreed on the new amount. Neither observation supports hardcoding zero. The agent issued only the one live refresh click captured in QA; subsequent checks were snapshot reads or isolated fixtures.

In the QA session, an unauthenticated wallet request initially returned 401, login later returned 200, and subsequent session/wallet GETs returned 200. Development Strict Mode session probes included `net::ERR_ABORTED` cleanup requests. After waiting for authenticated status before loading the wallet, a reload produced one wallet GET and no redirect loop. The original supplied image's failed-request causes remain unknown because statuses were absent; they were not used as the cause of the null wallet.
