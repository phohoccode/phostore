# P06 auth and security

## Intended trust path

`Admin browser -> Next same-origin server/BFF -> Supabase SSR cookie session -> server-only Admin SDK -> API bearer verifier -> Supabase Auth user -> local active admin_users OWNER/ADMIN -> PostgreSQL read/write model`.

The API remains the role authority. `createSupabaseAdminVerifier` rejects missing/invalid/expired tokens, unavailable verifier configuration and inactive/non-OWNER/ADMIN membership. Header role claims and user metadata are ignored. `Cache-Control: no-store` is attached to admin API responses.

## SDK controls

- Token source is an injected server adapter; the package never reads browser storage or service-role credentials.
- API origin is explicit; local HTTP is limited to loopback and non-local origins require HTTPS.
- Requests use `redirect:'error'`, bounded timeout, `no-store`, request IDs and safe error mapping.
- GET retries are bounded; PATCH/POST are never blindly retried. A GET can refresh an expired server session once.
- Product writes require the backend version and preserve 409 conflict semantics.
- Only actual backend paths are exposed. No force-paid, supplier retry, refund, decrypt, raw provider or plaintext delivery method exists.

## Mutation/BFF requirements for Gemini

The SDK cannot enforce a browser's cookie CSRF policy by itself. Any Next Server Action or BFF mutation must check the trusted `Origin` against the deployment origin, require the same-site session/CSRF token, validate the exact patch schema, and call the SDK server-side. Do not accept a browser-supplied role/subject header. Do not forward arbitrary URLs, methods or headers. Private pages must be dynamic/no-store and must not serialize access tokens or private DTOs into client HTML.

## Current admin-tree findings

The current `apps/admin/**` changes are Gemini-owned and were not changed by Codex. Read-only inspection found a client-side `AdminAuthProvider` that defaults to a DEMO user and stores an optional bearer token in `sessionStorage`, plus a client `LiveAdminDataProvider` that calls `/api/admin/*`. This is **not accepted as production auth evidence**: it does not prove Supabase verification, HttpOnly cookies, server membership, CSRF protection or real-data wiring. The current BFF forwards a browser Authorization header and includes an error detail field; Gemini must replace this with the SDK/session contract before calling the UI LOCAL_REAL_READ path secure.

The mock provider and DEMO mode may remain for explicitly labelled UI preview work. They must never be labelled LOCAL_REAL_READ or TEST_WORKFLOW, and the dashboard must not render mock amounts as live finance.

## Operational gates

No `.env` value was read or changed. No remote migration, Supabase production write, deployment, payOS operation, Telegram live send or supplier POST was performed. P04 `PLATFORM_COMPLIANCE_BLOCKED` and P05 live NO_GO remain in force. Admin membership must be provisioned by an operator-controlled backend migration/operation, never by browser input or user metadata.
