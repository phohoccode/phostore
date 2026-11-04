# API CONTRACT MATRIX

All routes below are reached by the Next BFF under `/api/admin/*`; the BFF calls the Fastify `/admin/*` route with a server-owned bearer token. Responses use `{ data, requestId }` and private reads are `no-store`.

| BFF path + method | Fastify route | Query/body | Source and result | Error mapping |
|---|---|---|---|---|
| `GET auth/session` | Next session boundary | cookie | encrypted server session, redacted identity | 200 anonymous/authenticated; 503 `AUTH_DATABASE_UNAVAILABLE` |
| `POST auth/login` | Next auth boundary | `{email,password}` | Supabase Auth + `admin_users` membership | 400/401/403/503; no token in JSON |
| `POST auth/logout` | Next session boundary | cookie + origin | revoke session | 200 or 403 origin |
| `GET catalog/categories` | `GET /admin/catalog/categories` | none | PostgreSQL categories | 401/503 |
| `GET catalog/products` | `GET /admin/catalog/products` | `page,limit,search,categoryId,status,sort` | PostgreSQL catalog, filter/sort before pagination | 400 `INVALID_QUERY`, 401, 422 broad query, 503 |
| `GET catalog/products/stats` | `GET /admin/catalog/products/stats` | none | PostgreSQL-derived catalog snapshot | 401/422/503 |
| `GET catalog/products/:id` | `GET /admin/catalog/products/:id` | UUID | PostgreSQL product DTO | 400/404/401 |
| `PATCH catalog/products/:id` | `PATCH /admin/catalog/products/:id` | versioned product patch | transactional PostgreSQL update + audit log | 400, 401/403 CSRF, 404, 409 stale version, 422 publish validation |
| `GET catalog/sync-runs` | `GET /admin/catalog/sync-runs` | none | PostgreSQL sync history (max 50) | 401/503 |
| `GET catalog/sync-runs/:id` | `GET /admin/catalog/sync-runs/:id` | UUID | PostgreSQL sync run | 400/404/401 |
| `POST catalog/sync-runs` | `POST /admin/catalog/sync-runs` | discriminated sync input | supplier GET-only sync worker + PostgreSQL | 400, 401/403 CSRF, 409 running, 503 missing consent/provider |
| `GET catalog/health` | `GET /admin/catalog/health` | none | PostgreSQL sync health | 401/503 |
| `GET supplier/wallet` | `GET /admin/supplier/wallet` | none | latest balance snapshot + freshness | null balance is unknown; 401/503 |
| `GET orders`, `GET orders/:id` | matching admin-read routes | page/status/search/date, UUID | PostgreSQL order read model | 400/401/404/503 |
| `GET payments`, `/summary`, `/health`, `/reconciliation`, `/:id` | matching payment routes | bounded page/status/UUID | PostgreSQL payment/test-only read model | 400/401/404/503 |
| `GET fulfillment`, `/health`, `/metrics`, `/reconciliation`, `/:id` | matching fulfillment routes | bounded page/status/UUID | PostgreSQL worker/read model | 400/401/404/503 |
| `GET customers`, `/:id` | matching customer routes | page/search/date, UUID | PostgreSQL customer read model | 400/401/404/503 |
| `GET overview` | `GET /admin/overview` | optional from/to | PostgreSQL admin read model | 400/401/503 |
| `GET settings` | `GET /admin/settings` | none | masked runtime projection | 401/503; no PATCH contract exists |

Mutations require the opaque session cookie, exact Origin and session-bound CSRF token. The BFF rejects browser Authorization headers and does not expose access/refresh tokens.
