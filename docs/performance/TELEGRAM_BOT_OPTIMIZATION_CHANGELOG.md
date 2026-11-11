# Telegram Bot optimization changelog

## 2026-11-11 — SQL-filtered customer read path

- `packages/customer/src/index.ts`: added `eligibleWhere()` containing the existing customer visibility policy (sellable, explicit title approval, supplier active, stock, freshness, availability, margin and reviewed-cost gates).
- `CustomerRepository.categories()`: replaced full projection transfer plus Node map/filter with one SQL aggregate grouped by category.
- `CustomerRepository.products()`: replaced full-catalog read plus `slice()` with SQL filtering, window total, bounded page fetch and `hasNext` derived from the authoritative total.
- `CustomerRepository.product()`: keeps opaque HMAC callback semantics, scans only candidate IDs, then fetches one projection row; `can()` still protects the returned DTO and preserves unavailable-product behavior.

The change preserves callback formats, title/description approval semantics, freshness and sellability rules, opaque-token validation, owner checks and checkout correctness. Checkout still performs its two-query ID resolution/current locked projection and does not trust the list read as a price, stock or payment decision.

Local evidence: categories transferred rows 527 → 111 and list/pagination 527 → 7 on the 527-product fixture. Post-change 100-sample content P95 remained 31.95–117.46 ms with 0% fixture errors under a synthetic 25 ms Telegram transport. The detail/quantity/checkout row counter includes the intentional opaque candidate scan and authoritative recheck; it is not a UI payload size.

Risk: the HMAC callback protocol intentionally remains opaque, so detail/checkout cannot use a direct SQL equality lookup. The SQL policy duplicates the application guard and must be updated together if business visibility rules change. Regression tests cover unavailable products, stale/stock/margin/cost gates, pagination, token tampering, checkout locks and Bot callbacks.
