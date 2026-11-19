# Supplier operational policy

## Currency

The store's sellable catalog, margin checks, checkout and wallet gates use
integer VND only. A source inventory endpoint may still expose another
denomination or an unverified denomination so Admin can audit the raw offer.
That raw value must not become sellable until the source snapshot contains a
valid VND amount and the source sales gate is satisfied.

The canonical application constant is
`SUPPLIER_OPERATIONAL_CURRENCY = 'VND'` in `@sumistore/contracts`. Database
migration `0064_supplier_policy_catalog_projection.sql` records the same
policy in `suppliers.capabilities`.

## Idempotency

`idempotencyGuarantee` describes the vendor's POST contract, not an internal
operation key:

- SumiStore: `UNVERIFIED` and legacy purchase semantics.
- CanBoSo: `UNVERIFIED`; the application persists a durable internal key before
  dispatch, but this does not claim vendor-side deduplication.
- Vuavia: `UNVERIFIED`; purchase is single-attempt and ambiguous results use
  reconciliation/reference binding.

An internal key must never be treated as proof that a supplier will deduplicate
the request.

## Sales control and fulfillment

Admin sales actions resolve a registered `SupplierSalesControlAdapter` through
one common contract (`status`, `enable`, `disable`). Supplier-specific gates
remain inside the adapter, so adding a source does not require another route
branch. An unknown or unregistered source fails closed.

Each purchase adapter also declares a normalized `purchasePolicy` in its
capabilities. The fulfillment engine uses it to decide whether a durable
internal key is needed and whether an uncertain result must be reconciled.
The policy also requires an explicit `purchaseEnabled` opt-in; an adapter that
omits the policy cannot dispatch a purchase POST.
The current sources all use `purchaseRetry: NEVER`; a timeout or ambiguous
POST is never automatically sent again. CanBoSo's durable key protects the
internal operation identity only, while Vuavia's exact order reference is
resolved by the read-only poller.

## Catalog projection

`catalog_supplier_projection` is the common read projection for Admin catalog,
source offers, categories, public catalog and customer checkout. SumiStore is
read from its legacy `supplier_products` rows; other suppliers are read from
`supplier_offers`. Supplier identity remains part of every projected row, so
equal external product or category IDs cannot collide across sources.

Migration 0064 is additive and does not enable supplier sales. Apply it in a
staging database first, compare counts, prices and categories by supplier, then
schedule the production migration with the normal backup and rollback plan.

Migration 0065 keeps future supplier rows out of the customer catalog until a
reviewed adapter/migration declares their customer sales gate. Admin source
offers remain available for audit. Supplier-id registry reads use a short
process-local cache (30 seconds); the cache is only an optimization and all
unknown IDs still fail closed.
