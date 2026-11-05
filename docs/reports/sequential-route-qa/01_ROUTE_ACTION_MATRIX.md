# Route action matrix

Status: IN_PROGRESS. No route is accepted based on compilation alone.

| Route | Control/action | Method/path | Result | Evidence |
| --- | --- | --- | --- | --- |
| /login | Real OWNER login | POST /api/admin/auth/login | PASS (action only) | DevTools request 42: 200; authenticated shell visible |
| /login | Remember session, redirects, reload/new tab/logout | auth GET/POST | PASS actions; outage cases TEST_ONLY | auth/evidence.json, 11 groups |
| / | Refresh/financial/integration status | four GETs | PASS action | overview/evidence.json, exactly four requests |
| / | Outage and retry | GET overview | TEST_ONLY | visible error and real recovery, eight requests |
| / | Idle, notifications, search/back, links/reload/mobile | navigation + GET | PASS actions | six real groups and one fault group |
| / | Populated recent list/detail, missing events, error, filters | GET orders/detail | TEST_ONLY | randomized isolated DB projections, three groups |
| /products | Search/filter/sort/categories/pagination | GET catalog/products | PASS actions | real runtime catalog; category loop 116 reads for 116 actions |
| /products | Two successive saves and reload | PATCH catalog/products/:id | TEST_ONLY, real stack | SQL read-back, returned version preserved |
| /products | Publish/unpublish | same PATCH | TEST_ONLY, real stack | SQL sellable true/false read-back |
| /products | Conflict, reload current version, save recovery | PATCH + GET product | TEST_ONLY, real stack | expected 409, then persisted successful save |
| /products | Validation/restore/discard | local controls | TEST_ONLY | no mutation on invalid/discard actions |
| /orders | Server amount/date sort, pagination, status tabs, keyboard headers | GET /api/admin/orders | TEST_ONLY | orders-isolated-db/evidence.json; API sort regression and 503 retry |
| /payments | Tab, status filter, search, refresh, detail contract | GET /api/admin/payments/* | PASS action on live runtime; populated TEST_ONLY | operational-routes-real/evidence.json; provider fields remain null when unavailable |
| /fulfillment | Status filter, search, refresh, detail contract | GET /api/admin/fulfillment/* | PASS action on live runtime; populated TEST_ONLY | operational-routes-real/evidence.json |
| /customers | Search, refresh, pagination and null spend | GET /api/admin/customers | PASS action on live runtime | operational-routes-real/evidence.json |
| /wallet | Authenticated balance read and refresh | GET /api/admin/supplier/wallet | PASS action; provider freshness depends on configured sync | operational-routes-real/evidence.json |
| /settings | Read, owner-only toggle, save and reload persistence | GET/PATCH /api/admin/settings | PASS action | operational-routes-real/evidence.json; API owner/CSRF tests |

Discovered page routes: /login, /, /dashboard (overview alias), /products, /orders, /payments, /fulfillment, /customers, /wallet, /settings. Full route acceptance remains open; subsequent routes are NOT_RUN until their sequential checks. Detailed safe request IDs/status/timings are retained in ignored evidence JSON, not raw HARs.
