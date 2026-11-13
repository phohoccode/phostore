# Customer Google Auth UI Contract

This contract is the handoff between the server auth implementation and the Customer UI. The UI consumes these routes; it must not implement OAuth, exchange codes, or read provider tokens.

## Entry points

| UI location | Action | Route | Result |
|---|---|---|---|
| `/login` | Google button click | Browser navigation to `GET /api/customer/auth/google/start?next=/account` | Server returns a redirect to Supabase `/auth/v1/authorize?provider=google` and sets an HttpOnly PKCE verifier cookie. |
| `/login` | Availability probe (optional) | `GET /api/customer/auth/google/start?probe=1&next=/account` | `200 { data: { available: true } }`, or `503 { error: { code: "GOOGLE_LOGIN_UNAVAILABLE" } }`. |
| `/auth/callback` | OAuth callback | Supabase redirects here with `code` (and optional provider/error parameters). | Server exchanges the Supabase code with the stored PKCE verifier, provisions the customer identity, creates the PhoStore session, then redirects to a safe relative `next` path. |
| any authenticated Customer page | Session status | `GET /api/customer/auth/session` | Returns `authenticated`, `customerId`, `email`, `csrfToken`, and authoritative `linkedProviders`. |
| any authenticated Customer page | Logout | `POST /api/customer/auth/logout` with `x-csrf-token` | Revokes the opaque server session and clears cookies. |

The UI must use the same-origin route. It must not call Google directly, construct a Google authorization URL, send a Google code to Supabase, or store access/refresh tokens.

## Redirect and `next`

`next` is a single-origin relative path. The server rejects absolute URLs, protocol-relative URLs, control characters, and `/admin` paths, falling back to `/account`. The callback never redirects to a client-supplied external origin. The server also carries an explicit `provider=google` marker through the Supabase `redirect_to` query so a stale Telegram/Google PKCE cookie cannot select the wrong callback flow.

The Supabase Dashboard must allowlist the actual application callbacks, for example:

```text
http://localhost:3000/auth/callback
https://phostore.shop/auth/callback
```

Google Cloud must use the Supabase Auth callback, not the website callback:

```text
https://<project-ref>.supabase.co/auth/v1/callback
```

## UI states

- **Idle:** show “Đăng nhập bằng Google”.
- **Loading:** disable the Google button while the browser is navigating; prevent duplicate clicks.
- **Unavailable:** `GOOGLE_LOGIN_UNAVAILABLE` means the server flag is off or the provider is not configured. Show a truthful unavailable message and keep Email/Password available.
- **Provider error/cancel:** callback redirects to `/login?error=...`; show a generic recoverable error and keep the form usable.
- **Success:** callback redirects to the validated `next` path; refresh session state from `/api/customer/auth/session`.
- **Identity conflict:** `ACCOUNT_MERGE_REVIEW_REQUIRED` is a conflict requiring support review. Do not retry by changing email or customer ID.
- **Already linked:** `linkedProviders` is the only authoritative UI signal. Do not infer identity from email, avatar, display name, or local flags.

## Ownership

Codex owns:

- `apps/admin/src/app/api/customer/auth/google/start/route.ts`
- `apps/admin/src/app/auth/callback/route.ts`
- `apps/admin/src/lib/server/customer-auth.ts`
- `packages/database/src/customer-auth.ts`
- `supabase/migrations/0039_customer_google_identity.sql`
- server tests and QA reports

Gemini owns the Customer pages/components and styles, including the Google button and loading/error presentation. There is no shared auth implementation file. Gemini must consume this contract and must not edit callback, server auth, repository, or migration files.

## Readiness flags

`CUSTOMER_GOOGLE_OIDC_ENABLED` defaults to `false`. The UI must render the unavailable state when the probe returns `503`; it must not fake a successful login. Enable the flag only after the Supabase Google provider, Google Cloud redirect URI, and Supabase redirect allowlist are configured and browser-tested.
