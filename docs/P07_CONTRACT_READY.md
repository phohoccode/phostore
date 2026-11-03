# P07 contract ready for Gemini

The Codex server contract is ready for thin Next wrappers. Import the existing package from a server-only module:

```ts
import { createAdminServerClient, createAdminSessionManager } from '@sumistore/admin-server';
```

## Read methods

`AdminServerClient` exposes `listOrders`, `getOrder`, `listCustomers`, `getCustomer`, `getOverview`, and `getSettings` in addition to the P02/P04/P05 methods documented in P06. Every method sends a server-held bearer token, `cache: 'no-store'`, `redirect: 'error'`, a request ID and an explicit API origin. The SDK retries only bounded GET failures; it never retries POST/PATCH.

| Method | API path | DTO | Pagination/filter |
|---|---|---|---|
| `listOrders` | `GET /admin/orders` | `AdminOrderPage` | page/limit/status/search/from/to |
| `getOrder` | `GET /admin/orders/:id` | `AdminOrderDetail` | UUID |
| `listCustomers` | `GET /admin/customers` | `AdminCustomerPage` | page/limit/search/from/to |
| `getCustomer` | `GET /admin/customers/:id` | `AdminCustomerDetail` | UUID |
| `getOverview` | `GET /admin/overview` | `AdminOverviewDto` | optional ISO `from`, exclusive `to`; default ICT day |
| `getSettings` | `GET /admin/settings` | `AdminSettingsDto` | none |

All API responses are `{data,requestId}` and `Cache-Control: no-store`. Invalid input is 400; missing record is 404; missing local read repository is 503; invalid/expired auth is 401. No route accepts a browser role or subject header.

## DTO semantics

- `amountVnd`, supplier balance and unknown spend remain nullable when the source has no validated value. A measured empty total is numeric zero.
- `mode` is `TEST`, `LIVE`, or `UNKNOWN`; TEST amounts are never reported as live revenue.
- Order detail timeline is built only from persisted payment/purchase/delivery events. No event is invented and no Telegram identity, secret, ciphertext, provider body or raw supplier ID is returned.
- Overview `workerState` is `UNKNOWN` until a persisted heartbeat contract exists. Pending jobs are not treated as liveness.
- Settings is read-only and returns operational flags only; keys, tokens and credentials are never returned.

## Pagination and errors

Server bounds are `1 <= page <= 100000` and `1 <= limit <= 100`. Sorting is stable by `created_at DESC, id DESC`. Search is bounded to 200 characters and does not search/return Telegram IDs. Date ranges are ISO timestamps with a maximum 366-day window.

## Auth handshake

1. The Next server wrapper reads an HttpOnly session cookie with `AdminSessionManager.requireAdminSession`.
2. It obtains the server-held access token with `getServerSessionToken`; the browser never supplies the bearer token.
3. The API verifies the Supabase token against Supabase Auth and then checks local active `admin_users` membership with role OWNER/ADMIN.
4. Mutations call `protectMutation` with exact expected origin and session-bound CSRF token, then use the versioned SDK method.
5. Logout calls `revoke`; refresh rotates the opaque session ID and revokes the previous record.

Gemini must replace the current generic proxy with allowlisted method/path wrappers. Do not expose `AdminSessionManager` credentials to Client Components.
