# Payments route

The live browser smoke logged in through the UI, opened Payments, switched to reconciliation, changed status, searched, refreshed, and returned to the route. Search is sent to the API so records beyond the current page can be found. Evidence: `.qa-artifacts/sequential-route-qa/operational-routes-real/evidence.json`.

Payment list values now come from the payment DTO. Provider transaction references, checksum state and idempotency state remain unknown unless the backend returns them. Detail opens through `GET /api/admin/payments/:id` and maps persisted payment events. The current backend is TEST-only and platform-compliance constrained; no live payment was created.
