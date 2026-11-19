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

## Catalog projection

`catalog_supplier_projection` is the common read projection for Admin catalog,
source offers, categories, public catalog and customer checkout. SumiStore is
read from its legacy `supplier_products` rows; other suppliers are read from
`supplier_offers`. Supplier identity remains part of every projected row, so
equal external product or category IDs cannot collide across sources.

Migration 0064 is additive and does not enable supplier sales. Apply it in a
staging database first, compare counts, prices and categories by supplier, then
schedule the production migration with the normal backup and rollback plan.
