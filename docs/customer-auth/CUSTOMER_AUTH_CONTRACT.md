# PhoStore Customer Authentication Contract

This is the server-owned contract for the Customer surface. The Admin surface remains under `/admin/**` and uses its existing `sumistore_admin_sid` session.

## Next.js BFF routes

| Method | Path | Request | Success | Errors |
|---|---|---|---|---|
| POST | `/api/customer/auth/register` | `{email,password}` | `201 {data:{authenticated:true,pendingVerification:false}}` or `202 {data:{authenticated:false,pendingVerification:true}}`; the confirmation link returns through `/auth/callback?provider=signup` and establishes the session after PKCE exchange | `400 AUTH_INPUT_INVALID`, `401 AUTH_INVALID_CREDENTIALS`, `429 AUTH_RATE_LIMITED`, `503 AUTH_PROVIDER_NOT_CONFIGURED` |
| POST | `/api/customer/auth/login` | `{email,password,next?}` | `200 {data:{authenticated:true,next}}` | `400`, `401`, `429`, `503` |
| POST | `/api/customer/auth/logout` | `x-csrf-token` matching `customer_auth_csrf` | `200 {data:{success:true}}` | `403 CSRF_INVALID` |
| GET | `/api/customer/auth/session` | Customer cookies | `200 {data:{authenticated:false}}` or authenticated profile, CSRF token, and authoritative `linkedProviders` from `customer_identities` | `503` on provider/database failure |
| POST | `/api/customer/auth/forgot-password` | `{email}` | `200 {data:{accepted:true}}` (generic, regardless of account existence); reset link returns through `/auth/callback?provider=recovery` after PKCE exchange | `400`, `429`, `503` |
| POST | `/api/customer/auth/resend-confirmation` | `{email}` | `200 {data:{accepted:true}}` | `400`, `429`, `503` |
| POST | `/api/customer/auth/reset-password` | `{password}` + CSRF | `200 {data:{success:true}}` | `400`, `401`, `403`, `503` |
| GET | `/api/customer/auth/telegram/start?next=/account` | none; add `mode=link` for an authenticated customer | HTTP 302 to the Supabase `/auth/v1/authorize?provider=custom:telegram` URL; the server stores only the short-lived PKCE verifier in an HttpOnly cookie | `401 SESSION_EXPIRED` for link mode, `503 TELEGRAM_LOGIN_UNAVAILABLE` or `AUTH_PROVIDER_NOT_CONFIGURED` |
| GET | `/api/customer/auth/google/start?next=/account` | none; the UI may first send `probe=1` to check availability | HTTP 302 to the Supabase `/auth/v1/authorize?provider=google` URL; the server stores only the short-lived PKCE verifier in an HttpOnly cookie. A probe returns `200 {data:{available:true}}` or `503 GOOGLE_LOGIN_UNAVAILABLE` | `503 GOOGLE_LOGIN_UNAVAILABLE` or `AUTH_PROVIDER_NOT_CONFIGURED` |
| POST | `/api/customer/auth/telegram/link` | CSRF header and customer session | `200 {data:{botStartPayload,expiresAt,botUsername}}` | `401 SESSION_EXPIRED`, `403 CSRF_INVALID`, `409 ACCOUNT_MERGE_REVIEW_REQUIRED`, `503 TELEGRAM_BOT_NOT_CONFIGURED` |
| POST | `/api/customer/auth/telegram/link/confirm` | Internal Bot bridge: `{token,telegramUserId}` plus `x-customer-bot-link-proof` HMAC | `200 {data:{linked:true}}` | `400 LINK_CHALLENGE_INVALID`, `403 LINK_PROOF_INVALID`, `409 ACCOUNT_MERGE_REVIEW_REQUIRED`, `503 LINK_PROOF_UNAVAILABLE` |
| GET | `/auth/callback?state=&code=&provider=signup|recovery` | Supabase email confirmation/recovery callback; Google/Telegram callbacks carry a one-time `app_state`, provider marker, Supabase code and transaction-specific HttpOnly PKCE cookie | Redirect to the transaction-bound local path after Supabase PKCE exchange | `AUTH_STATE_INVALID`, provider errors |

All request bodies are server validated. `next` accepts only a single-origin relative path and rejects `/admin`, protocol-relative URLs, control characters, and malformed values. Authenticated responses are `Cache-Control: no-store`.

IP rate keys ignore `X-Forwarded-For` and `X-Real-IP` by default. Configure `CUSTOMER_AUTH_TRUSTED_PROXY_HOPS` (1..10) only when direct app access is blocked and every trusted ingress appends or overwrites `X-Forwarded-For`. The immediate ingress is included in the hop count: one proxy selects the rightmost header address; two proxies select the second from the right. With zero/unset/invalid configuration or missing/invalid IP, callers share the conservative `unknown` bucket. This must be configured for per-client limits in production.

Fastify `GET /customer/orders` returns only the verified customer's rows. Each row includes `status` from `fulfillment_state`, the separate payment/purchase/fulfillment states, quantity, price snapshot, computed `total_amount`, `currency: "VND"`, and `created_at`; the SQL query uses the verified `customer_id` and accepts no owner selector.

## Cookies and ownership

Production uses HttpOnly `__Host-customer_auth`; local/test uses `customer_auth_session`. Both are opaque random values whose SHA-256 digest is stored. Access and refresh tokens are AES-256-GCM encrypted at rest in `customer_auth_sessions`. `customer_auth_csrf` is a readable double-submit CSRF token. No token or `customer_id` is accepted from the browser as an authority source.

`customer_id` is the stable business identity. Supabase UUID, Telegram OIDC `sub`, and numeric Bot IDs are provider identities. Identity uniqueness is enforced by `(provider, provider_subject)`; conflicts return `ACCOUNT_MERGE_REVIEW_REQUIRED` and never reparent orders automatically.

The web session has an absolute lifetime controlled by `CUSTOMER_SESSION_TTL_SECONDS`. The provider access-token expiry is stored separately and may be refreshed while the absolute deadline remains valid; refresh never silently extends that deadline. Logout is local to the current browser session: it revokes the server-side session hash and clears the auth/CSRF cookies.

Google and Telegram OAuth starts create a one-time, server-owned `app_state` transaction. The transaction stores the provider, encrypted PKCE verifier, safe next path, expiry, and (for linking) the exact session hash/customer. The PKCE cookie name includes the transaction state, so concurrent tabs do not overwrite one another. The callback consumes state atomically and checks the provider, verifier, and linking session before exchanging the provider code. A rejected callback requires a fresh start.

Existing numeric Bot identities are copied idempotently into `customer_identities` as `TELEGRAM_BOT` by migration `0038`; existing `orders.customer_id` and payment rows are untouched. Website linking creates a hashed, expiring one-time challenge and returns the server-configured Bot username. The Bot consumes `/start link_<token>` using the verified `ctx.from.id` before normal Bot profile provisioning. If the Bot already has a customer, the explicit challenge may attach the empty web profile's identities and sessions to that Bot-only customer, preserving historical orders. Web-side orders/legacy grants, an existing different Bot identity, or a Bot customer already claimed by a web account return `ACCOUNT_MERGE_REVIEW_REQUIRED`. See [ownership policy](../P02_CUSTOMER_IDENTITY_OWNERSHIP.md) for the complete guards. Invalid/expired codes, account conflicts and transient failures have distinct Bot responses. If a Telegram client opens the chat without forwarding the deep-link payload, the UI displays the exact `/start link_<token>` command for manual copy/send and polls the authoritative session until the link is visible.

## Fastify API V1

When `verifyCustomer` is configured by the runtime, `GET /customer/me` and `GET /customer/orders` require a verified customer bearer session. Ownership is derived from the verifier and query uses `orders.customer_id`; request parameters cannot select another customer. Missing, denied, or unavailable auth returns `401`, `403`, or `503` respectively.

`GET /customer/dashboard` is the composite profile/overview/recent-orders endpoint. It verifies the bearer once and computes count plus page from one ownership-scoped SQL statement. Pagination is bounded and ordered by `created_at DESC, id DESC`; the client cannot provide an owner selector. Public order state is projected from payment/purchase/fulfillment state with `PAID` taking precedence over raw fulfillment labels; delivery progress remains in the separate fulfillment fields.

## Telegram status

The only website start is Supabase `/auth/v1/authorize?provider=custom:telegram`; Next.js never calls Telegram authorization directly. Supabase brokers provider state/nonce, while the short-lived app PKCE verifier is kept in an HttpOnly cookie and sent only when exchanging the Supabase-issued code. A raw Telegram authorization code cannot be used by this callback. Telegram OIDC is **not browser-verified** in this repository. Unless the operator configures and verifies the Supabase custom OIDC provider, callback allowlist, and BotFather settings, the start endpoint intentionally returns `TELEGRAM_LOGIN_UNAVAILABLE`/`AUTH_PROVIDER_NOT_CONFIGURED`. OIDC `sub` is never cast to a numeric Bot ID and historical Bot orders are not auto-linked.

Google uses the same callback and session architecture with the Supabase native `google` provider. The callback accepts only the Supabase-issued authorization code and the matching HttpOnly PKCE verifier cookie. The Google identity subject is stored as `provider='GOOGLE'`; it is never inferred from email, display name, avatar, or a client-provided customer ID. `CUSTOMER_GOOGLE_OIDC_ENABLED` remains disabled until the external provider and redirect allowlist are verified.

## UI boundary

Gemini may create/edit Customer UI routes and components (`/`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/account/**`) and call the BFF routes above. Security-owned files are `apps/admin/src/lib/server/customer-auth.ts`, `apps/admin/src/app/api/customer/auth/**`, `apps/admin/src/app/auth/callback/**`, the account server layout, Fastify customer verifier/routes, database repository, and migrations. Do not edit Admin auth internals or pass credentials to the browser.

## State transitions

Visitor → email registration → pending confirmation (no session) → confirmed email session → revoked/expired session. A verified Telegram session is a separate provider identity; linking is explicit and conflict-safe. An identity already linked to another `customer_id` enters review, never an automatic merge.
