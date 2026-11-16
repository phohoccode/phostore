# P01 — Implementation report

## Chosen design

The existing `packages/sumistore` remains the transport/parser owner. `SupplierRegistry` resolves an explicit supplier ID and exposes a narrow catalog facade and purchase provider. It fails closed for unknown/disabled IDs and never falls back to SumiStore. This is smaller and safer than introducing a plugin framework or copying an HTTP client. `apps/api` receives the registry through `packages/catalog` runtime; checkout stock preflight and Worker use the same canonical registry/adapter path. Bot and customer delivery continue reading the DB domain and do not call a supplier adapter.

```text
catalog runtime ── SupplierRegistry ── SumistoreSupplierAdapter ── existing SumistoreClient/parser
payment preflight ── SupplierRegistry.catalog('sumistore')
worker ── SupplierRegistry.purchaseProvider(order.supplier_id) ── existing FulfillmentEngine
```

`SupplierCapabilities` records pagination, stock semantics, product types, fulfillment mode, order lookup and verified/unverified idempotency. `SupplierError` exposes bounded typed codes while raw vendor details stay out of logs. Purchase evidence remains encrypted and supplier selection is checked again under the worker lease.

## Files changed

- `packages/sumistore/src/core/supplier.contracts.ts`, `supplier.types.ts`, `supplier.errors.ts`, `supplier.registry.ts`: versioned typed contracts, capabilities and fail-closed registry.
- `packages/sumistore/src/sumistore.adapter.ts`: SumiStore adapter wrapping existing transport/parser.
- `packages/catalog/src/runtime.ts`, `packages/payments/src/index.ts`: catalog and stock preflight use the registry.
- `apps/worker/src/fulfillment-runtime.ts`, `packages/fulfillment/src/index.ts`: Worker constructs the registry; purchase/recovery resolve and verify immutable supplier binding, correlation and pending/reconciliation outcome.
- `packages/catalog/src/sync.ts`, `packages/sumistore/src/availability.ts`: normalize typed supplier errors to safe operational codes.
- `supabase/migrations/0048_supplier_abstraction.sql`: additive supplier/offer namespace, order/purchase binding, operation key, backfill and constraints.
- `packages/sumistore/src/core/supplier.registry.test.ts`, `packages/database/src/supplier-abstraction-migration.test.ts`: registry and local migration invariants.
- `docs/suppliers/P01_CURRENT_STATE_AUDIT.md`, `P01_TEST_EVIDENCE.md`, `P02_CANBOSO_INTEGRATION_CONTRACT.md`.

## Migration and rollout

`0048_supplier_abstraction.sql` creates `suppliers`, `supplier_offers`, adds `orders.supplier_id/supplier_offer_id`, and adds `supplier_purchases.supplier_id/operation_key/request_fingerprint`. Existing rows backfill to `sumistore`; unique `(supplier_id, external_product_id)` and `(supplier_id, operation_key)` prevent namespace collisions and duplicate operations. No legacy column is dropped or renamed. Dry-run queries and the expand-only policy are included in the migration. Apply first on a local/preview clone, verify counts and duplicate queries, then deploy application code; rollback means application rollback while keeping the additive schema.

## Remaining blockers

SumiStore server-enforced idempotency, full order-history schema and live pending semantics remain unverified. CanBoSo key/header placement, idempotency retention, 409/429/503 behavior and manual fulfillment payload must be verified in P02. P01 does not need or contain a CanBoSo key and does not make live supplier calls.
