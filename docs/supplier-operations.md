# Supplier operations and operational wallets

## Adding a supplier

The `suppliers` database row is the catalog membership gate. It does not grant runtime
health, sync or sales capabilities, and does not authorize customer publication.

`SupplierOperationsRegistry` in `packages/catalog/src/supplier-operations.ts` owns dispatch.
`apps/api/src/supplier-operations.ts` is the composition boundary for the three existing
integrations. Add a new adapter there, or create the default registry and register an
additional adapter before passing it as `catalog.supplierOperations` to `createApi`.
Do not add vendor branches to `catalog-routes.ts` or change the generic BFF endpoints.

An adapter may implement:

- `health()` returning `CatalogSupplierHealth` with its own supplier ID.
- `sync(actor)` returning a `RUN` (HTTP 202) or `SNAPSHOT` (HTTP 200) result with its own ID.
- `sales` implementing the existing `SupplierSalesControlAdapter`. Set
  `requiresOwnerApproval: true` when activation requires an Owner; validate the
  provider-owned approval payload inside the sales adapter.

`SupplierSalesControl` is also a supplier-neutral dispatcher. Its constructor accepts
an iterable of `[supplierId, salesAdapter]` entries and registers no implicit sources;
`register(id, salesAdapter)` can add another source explicitly. The current adapters
are assembled in `packages/catalog/src/runtime.ts`. SumiStore's database transaction
and balance gates live in `SumistoreSalesControl`; Vuavia owns both approval validation
and its `requiresOwnerApproval` capability. A fourth source needs only an adapter and
explicit composition, without changing the dispatcher or injecting legacy services.
For an entirely new API source, register its sales capability in
`SupplierOperationsRegistry` as described above as well.

Unknown database IDs return `INVALID_SUPPLIER_ID`. Known suppliers missing a capability
return HTTP 503 with `SUPPLIER_HEALTH_UNAVAILABLE`, `SUPPLIER_SYNC_UNAVAILABLE` or
`SUPPLIER_SALES_CONTROL_UNAVAILABLE`. There is no default supplier adapter. Results
with a mismatched health/sync supplier ID are rejected.

`apps/api/src/supplier-operations.test.ts` registers a synthetic fourth supplier using
these contracts and exercises the real HTTP routes with an isolated local database.
It makes no supplier purchases.

## BFF boundaries

`route.ts` retains the shared browser header/path/body checks, authentication,
Origin/CSRF protection and error envelope. Domain handlers are in
`apps/admin/src/lib/server/admin-bff-{supplier,catalog}-{read,mutation}.ts`.
Catalog PATCH and website image handlers retain their session/CSRF/Origin protection,
binary limits, version checks and cache invalidation.

Supplier sales and empty sync payloads share validators from contracts. Generic
approval objects are forwarded intact; provider-specific approval validation and
Owner activation gates remain enforced by the backend. Vuavia also retains its
existing Owner and approval checks in the supplier BFF domain.

### Read dispatch and new supplier metadata

`admin-bff-read-handler.ts` only dispatches supplier, catalog, content, payment,
fulfillment, order/customer and overview/settings read domains. Each domain owns its
query allowlist. Unknown and duplicate query keys return `INVALID_QUERY` before
upstream I/O. Session/header/path checks stay in `admin-bff-gateway.ts`; mutation
Origin/CSRF/Owner rules are unchanged.

`supplierAdminReadPath` in contracts is shared by the browser provider, BFF and
server SDK. It permits only `GET suppliers/:id/{status,balance,products,orders,reconciliation}`
and numeric `orders/:id` metadata reads. It cannot proxy arbitrary URLs, delivery
endpoints, refresh or reconciliation mutations. New integrations must return curated
Admin metadata without supplier credentials or delivery contents.

A new source following these API paths and standard pagination (`page` 1–100,
`limit` 1–100) needs no supplier-specific BFF dispatch. Vuavia's existing zero-based
`page`/`size` and product filters are retained in a legacy contract profile. Different
wire conventions require a contract profile or normalization at the API boundary.
`LiveAdminDataProvider.getSupplierRead` returns `unknown`; callers must validate the
source response schema before display. Existing typed source methods stay compatible.

This is a transport extension, not automatic supplier onboarding: the API still owns
registry membership, implemented endpoints, capability checks and response schemas.
An unavailable read remains the API's error; BFF does not fabricate a response or
fallback to another supplier. Existing SumiStore wallet/catalog paths remain valid.
`admin-bff-read-contract.test.ts` exercises a fourth supplier through the real session
gateway with a local HTTP fixture; existing badge and mutation gate tests cover the
preserved auth/error behavior.

## Operational VND wallets

`supplier-wallet.ts` normalizes each source before evaluating one common status and
threshold policy. `supplier-wallet-vnd.ts` supplies the backend's configured
`lowBalanceThresholdVnd` to all three cards used by the overview and wallet pages.
A missing or invalid threshold remains absent; zero disables the low-balance warning.

Only explicitly denominated VND is operational. CanBoSo may supply an explicit
`balanceVnd` alongside another primary asset. Other denominations, legacy unverified
units, USD/USDT asset offsets and exchange rates never determine the displayed
amount or low-balance state. Raw backend snapshots and transport contracts remain
unchanged for audit.

Decimal strings retain precision. Unsafe numeric amounts are rejected. Configuration,
authentication, rate limits and stale/error states take precedence over a healthy
balance. Zero VND remains empty even when a raw snapshot contains other assets.
