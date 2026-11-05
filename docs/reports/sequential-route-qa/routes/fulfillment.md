# Fulfillment route

The live browser smoke exercised status filtering, search, refresh and navigation. Evidence: `.qa-artifacts/sequential-route-qa/operational-routes-real/evidence.json`.

The UI now preserves unknown amount, maps purchase and delivery states separately, and fetches detail/events from `GET /api/admin/fulfillment/:id`. Supplier references remain redacted. Live supplier purchase and delivery were not attempted.
