# P07 Gemini Security Fix Request

Codex inspected the current `apps/admin/**` source and did not edit it. These are actionable blockers for Gemini. They must be fixed before any go-live claim.

## G-01 — Remove password-anything and token injection (CRITICAL)

- **Target:** `apps/admin/src/lib/server/session.ts:133-181`, and login body handling in `apps/admin/src/app/api/admin/[...path]/route.ts:308-327`.
- **Reproduction:** with Supabase URL unset/placeholder, send `POST /api/admin/auth/login` with any valid-looking email and any non-empty password. The current branch creates `p07_bearer_*` and returns a session. Sending a `token` body also creates a session without proving its origin.
- **Root cause:** local deterministic credentials are treated as authentication.
- **Patch:** remove `token` from the browser login contract; authenticate only through Supabase Auth/PKCE or an explicitly configured server-side provider. Validate access token, refresh token and UUID subject; reject missing refresh token. Never derive role from email text.
- **Acceptance:** wrong password, unknown user, expired token and malformed provider response return 401 with no `Set-Cookie`; no token appears in body, HTML, logs or browser storage.

## G-02 — Fail closed on membership and database outages (CRITICAL)

- **Target:** `session.ts:64-86,186-208`.
- **Root cause:** configured PostgreSQL errors fall back to `DevMemorySessionStore`; API membership/network errors in non-production still establish a role.
- **Patch:** use the persisted `PostgresAdminSessionStore` whenever a database is configured; return an auth-unavailable error when it cannot be reached. Every login must complete provider verification and active `admin_users` OWNER/ADMIN membership. A test-only in-memory store must be dependency-injected by tests, never selected by runtime fallback.
- **Acceptance:** API down, DB down, inactive membership and SUPPORT role all fail closed (401/403), with no cookie.

## G-03 — Return authoritative role from the server (HIGH)

- **Target:** `session.ts:196-198,207-208`.
- **Root cause:** `email.includes('owner')` decides the role label after a health call that does not return membership role.
- **Patch:** add/use a server-only identity endpoint or verifier that returns the role selected from `admin_users`; never infer privilege from email or user metadata. Apply the same check on every API request.
- **Acceptance:** changing only email casing/text cannot change OWNER/ADMIN; forged role headers and metadata remain ineffective.

## G-04 — Remove synthetic BFF responses and enforce mutation contract (HIGH)

- **Target:** `apps/admin/src/app/api/admin/[...path]/route.ts:54-57,130-132,308-366`.
- **Patch:** remove `return successResponse([], requestId)` for `GET catalog/sync-runs`; call the allowlisted SDK route or return a truthful 404/501. Enforce exact Origin and JSON/body limits on login/logout too; keep no-store and safe error mapping. Do not forward arbitrary path/method/header data.
- **Acceptance:** every successful DTO is from the API/DB; unavailable API returns an error state with request ID; no synthetic empty list is shown as a successful sync history.

## G-05 — Remove runtime simulations and fabricated health (HIGH)

- **Targets:** `AdminSidebar.tsx:33-36,193-200`, `WalletBalanceCard.tsx:28,64-177`, `OrderDetailDrawer.tsx:182-227`, `PaymentDetailDrawer.tsx:196-206`, `FulfillmentDetailDrawer.tsx:215-272`.
- **Patch:** remove demo buttons/toasts and fixed counts/time/ONLINE state. Render real DTO values, `UNKNOWN`, empty state or error state. Keep test fixtures only under `apps/admin/__tests__` and behind explicit test harnesses.
- **Acceptance:** clicking a UI control cannot claim a state change unless a real allowlisted mutation returns success; no runtime source contains `INITIAL_*`, `MockAdminDataProvider` or simulated operational success.

## Required regression matrix

Run after patch:

1. `pnpm --filter @sumistore/admin typecheck`
2. `pnpm --filter @sumistore/admin build`
3. `pnpm --filter @sumistore/admin test`
4. Browser E2E with a real Supabase test user and local active `admin_users`: wrong password, non-admin, inactive admin, expiry, logout replay, refresh, exact Origin/CSRF, API-down and DB-down.
5. Generated bundle scan and browser JS inspection for access/refresh tokens, demo fixtures and simulated success handlers.
