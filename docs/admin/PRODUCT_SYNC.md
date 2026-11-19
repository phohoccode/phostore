# Product sync boundaries

`use-product-sync.ts` owns React state, operation locks, cancellation and notifications.
It depends on five catalog/supplier provider methods rather than the full Admin
provider. Its return API remains the same for the products controller.

## Supplier identity and orchestration

- `supplier-display.ts` maps the three existing IDs to their established labels.
  Every other ID is displayed as `Nguồn hàng (<id>)`, including progress, success
  and partial-failure summaries. No unknown ID is presented as SumiStore.
- `catalog-sync-state.ts` resolves registry scopes, deduplicates IDs, aggregates
  supplier health and creates progress/result summaries. Empty registries fail
  explicitly instead of being reported as a successful sync.
- `catalog-supplier-sync.ts` runs each supplier independently. `RUN` responses are
  polled through the existing bounded poller; `SNAPSHOT` responses must be fresh,
  successful and belong to the requested source. Existing vendor diagnostic codes
  remain available, while new sources get neutral errors.
- Stock checks use legacy product-level sync only for an explicit `sumistore`
  supplier ID. Other sources use registry sync. Missing/invalid supplier IDs fail
  before a mutation; a fourth source never falls through to SumiStore's endpoint.

Known labels are display aliases, not a registry allowlist. The hook can accept a
new registry scope and the `ALL` operation includes registry IDs automatically.
Product filter options and backend supplier capabilities remain owned by their
respective modules.

## Lifecycle and feedback

Registry enumeration happens inside the sync try/finally and accepts an AbortSignal
through `getCatalogSupplierIds(options?)`. Registry failure releases operation locks
and resolves the pending notification as an error, so the user can retry.

A scope/readiness change or unmount aborts registry reads, sync/polling and stock
checks and immediately dismisses an unfinished toast. Old operations cannot release
a newer operation's lock or publish a late success. Health requests use sequence
guards; a health failure is handled and cannot leave an unhandled rejection.

Each source's outcome stays independent: partial success is shown as a warning,
and failed, stale or mismatched snapshots do not become successful results. The
catalog/stock error context describes missing product catalog data rather than
wallet balances. Mutations are not automatically retried.

## Validation

Local fixtures and intercepted provider calls cover a fourth source, progress and
partial result labels, health mismatches, empty/duplicate registries, registry failure
and retry, scope changes with late responses, unmount cancellation, duplicate clicks,
legacy product sync and missing supplier IDs. No test calls a supplier API.

Relevant tests: `use-product-sync.test.ts`, `catalog-sync-state.test.ts`,
`catalog-supplier-sync.test.ts`, `supplier-display.test.ts`, plus the existing
catalog contract, provider and poller tests in the Admin suite.
