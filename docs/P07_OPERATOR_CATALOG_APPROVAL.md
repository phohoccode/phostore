# P07 operator catalog approval

New supplier rows remain unpublished until an authenticated operator reviews them. P07 does not auto-publish the 500 local rows and does not run a supplier POST.

1. Start loopback PostgreSQL and apply migrations. Confirm `DATABASE_URL` points to the intended local database; use `TEST_DATABASE_URL` only for an isolated test database.
2. Run a read-only catalog sync only after checking supplier consent and rate limits. Production defaults to `CATALOG_SYNC_INTERVAL_SECONDS=900` (15 minutes). Set it to `0` to disable deployment-managed scheduling, or choose a supported cadence of at least 300 seconds; an owner-saved Admin setting remains authoritative. Align `SUPPLIER_DATA_MAX_AGE_SECONDS` with the actual cadence.
3. Log in through the secure server session once Gemini wires the P07 BFF. Query `/admin/catalog/products?page=1&limit=25` and select a row with fresh supplier data, known stock, known cost, valid margin and `effectiveSellable` guards.
4. Review and explicitly set approved title/description, positive VND sale price, current `version`, and `isPublished=true` using the versioned PATCH. A 409 requires refetch and an operator decision.
5. Re-read the row and confirm `effectiveSellable=true`, freshness and warnings. Only then run the local bot read test; do not enable sales, purchase, payOS live or supplier POST.

The approval is auditable through the existing catalog audit log. Never paste Telegram IDs, provider keys or session tokens into commands or chat. A blank/failed/stale catalog is shown as empty or unavailable; it is never filled with dashboard fixtures.
