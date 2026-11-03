# P07 auth and BFF contract

## Server-owned session

`@sumistore/admin-server` now provides `AdminSessionManager` and `PostgresAdminSessionStore`. Migration `0008_admin_sessions.sql` creates a persisted session table with TTL, revocation timestamps, role, CSRF hash and encrypted access/refresh token ciphertext. The browser receives only an opaque random `sumistore_admin_sid` cookie:

```text
HttpOnly; SameSite=Lax; Path=/; Max-Age=<ttl>; Secure (production)
```

The session ID is SHA-256 hashed before storage. Tokens are sealed with AES-256-GCM using `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`; plaintext tokens are never written to the table or cookie. `establish` always creates a new ID. `rotate` revokes the old ID before storing the new credentials, preventing fixation and replay. `revoke` is idempotent.

## Required Next wrapper behavior

- Login/callback must exchange Supabase credentials server-side, verify the returned subject through the API admin membership check, then call `establish`.
- Session reads call `requireAdminSession` and `getServerSessionToken`; they never read `localStorage`/`sessionStorage` and never trust browser `Authorization`, role or subject headers.
- Logout calls `revoke` and clears the cookie with `Max-Age=0`.
- Refresh uses `getServerSessionCredentials` server-side and `rotate`; refresh tokens are not serialized to HTML or JSON.
- Private pages are dynamic/no-store and server-guarded before data is rendered.

## BFF allowlist

The current Gemini catch-all proxy is not accepted. Replace it with an explicit table:

| Browser route | Method | SDK call |
|---|---|---|
| `/api/admin/orders` | GET | `listOrders` |
| `/api/admin/orders/:id` | GET | `getOrder` |
| `/api/admin/customers` | GET | `listCustomers` |
| `/api/admin/customers/:id` | GET | `getCustomer` |
| `/api/admin/overview` | GET | `getOverview` |
| `/api/admin/settings` | GET | `getSettings` |
| `/api/admin/catalog/products/:id` | PATCH | `updateCatalogProduct` after Zod/version/CSRF |
| `/api/admin/catalog/sync-runs` | POST | `startCatalogSync` after CSRF |

Reject unknown path segments, unknown methods, encoded traversal, absolute URLs, arbitrary query forwarding and browser-supplied Authorization. Return only safe `{error:{code},requestId}`. Use `no-store` on every private response.

## Mutation protection

`protectMutation` requires a live session, exact `Origin` equality with `ADMIN_ALLOWED_ORIGINS`/deployment origin, JSON content type, bounded body size, SameSite cookie and a session-bound CSRF token. Missing/mismatched Origin or CSRF is 403. Expired/revoked session is 401. A stale catalog version is 409 and is never retried.

Configuration placeholders are in `.env.example`: `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, `ADMIN_SESSION_TTL_SECONDS`, `ADMIN_SESSION_COOKIE_NAME`, `ADMIN_SESSION_SECURE_COOKIE`, and `ADMIN_ALLOWED_ORIGINS`. A real 32-byte key must be provisioned out-of-band; the placeholder fails closed.
