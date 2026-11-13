# Customer Google Login QA Report

## Scope and current status

Google Login is implemented through the Supabase native `google` provider and the existing server-side PKCE/session architecture. Live Google Login is **NO-GO** until the external provider configuration and a real browser test are completed.

## Audit map

| Chủ đề | File/route thực tế | Đang có | Cần bổ sung/sửa | Rủi ro |
|---|---|---|---|---|
| Customer login | `apps/admin/src/app/login/page.tsx`, `components/customer-auth/login-form.tsx`, `components/customer-auth/google-login-button.tsx` | Google button, probe, loading, disabled and unavailable states are wired to the contract | Verify in a real browser after provider setup | Browser E2E still pending |
| Customer account identity display | `components/customer-auth/account-overview.tsx`, `account-security.tsx` | Linked providers render only from `session.linkedProviders`; loading/unknown state does not invent Email/Google/Telegram | Verify with a real authenticated session | Live identity mapping still pending |
| OAuth callback | `apps/admin/src/app/auth/callback/route.ts` | Supabase code → PKCE exchange for Email, Telegram, Google | Keep provider marker and safe `next` behavior | Live callback still needs browser evidence |
| Supabase server/client boundary | `apps/admin/src/lib/server/customer-auth.ts`, `workspace-env.ts` | Server-only Supabase REST/PKCE and encrypted opaque session | No provider secret in app runtime | Stale process must be restarted after `.env` changes |
| Customer BFF | `apps/admin/src/app/api/customer/auth/google/start/route.ts`, `.../session/route.ts`, `.../logout/route.ts` | Same-origin start, probe, session and logout contracts | Gemini must call these routes only | Incorrect UI integration could bypass the contract |
| Identity mapping | `packages/database/src/customer-auth.ts` | Transactional/idempotent SUPABASE + GOOGLE identity mapping and conflict fail-closed | Apply migration in the target environment | Unapplied migration blocks live callback |
| Schema | `supabase/migrations/0038_customer_auth_identity.sql`, `0039_customer_google_identity.sql` | Unique provider subject and Google check constraint | Run only through reviewed deployment process | Production schema state is not verified here |
| Admin auth | `apps/admin/src/lib/server/session.ts`, admin API routes | Separate admin session and membership checks | No Google-to-admin path | Must retain admin boundary in E2E |

The local server was restarted after the environment change. The Google probe returned `200 {"data":{"available":true}}`, and Supabase returned a `302` to Google with the configured Supabase Auth callback. This proves the local start path and provider broker are reachable; it does not prove a completed user login.

## Findings before implementation

| Area | Evidence | Gap |
|---|---|---|
| Login UI | `apps/admin/src/components/customer-auth/login-form.tsx` | Email and Telegram existed; no Google entrypoint. |
| Callback | `apps/admin/src/app/auth/callback/route.ts` | Accepted signup, recovery, and Telegram only. |
| Server auth | `apps/admin/src/lib/server/customer-auth.ts` | No Google start/exchange path. |
| Identity repository | `packages/database/src/customer-auth.ts` | Provider union lacked `GOOGLE`; linking helper was Telegram-specific. |
| Schema | `supabase/migrations/0038_customer_auth_identity.sql` | Provider check constraint lacked `GOOGLE`. |
| External provider | Supabase/Google Cloud | Must be configured and browser-verified by the operator. |

## Changes

| File | Change |
|---|---|
| `apps/admin/src/app/api/customer/auth/google/start/route.ts` | Added guarded Supabase-native Google authorize start and HttpOnly PKCE cookie. |
| `apps/admin/src/app/auth/callback/route.ts` | Added Google callback dispatch and PKCE exchange. |
| `apps/admin/src/lib/server/customer-auth.ts` | Added Google start/completion, claim validation, and shared session provisioning. |
| `apps/admin/src/lib/server/customer-auth.ts`, `apps/admin/src/app/auth/callback/route.ts` | Added explicit `provider=google` / `provider=custom:telegram` callback markers so stale PKCE cookies cannot cross-classify flows; added truthful Google error codes. |
| `apps/admin/src/app/auth/callback/route.ts`, `apps/admin/src/lib/server/customer-auth.ts` | Expire both PKCE cookies on callback failure and map expired/invalid Supabase codes to `AUTH_STATE_INVALID` instead of a misleading provider outage. |
| `packages/database/src/customer-auth.ts` | Added `GOOGLE` identity provider and generalized verified provider linking. |
| `supabase/migrations/0039_customer_google_identity.sql` | Allows Google identities in `customer_identities`. |
| `packages/config/src/index.ts` | Added `CUSTOMER_GOOGLE_OIDC_ENABLED`. |
| `compose.production.yml`, `.env*.example` | Propagate and document the feature flag. |
| `docs/CUSTOMER_GOOGLE_AUTH_UI_CONTRACT.md` | Gemini UI handoff contract. |
| `apps/admin/src/components/customer-auth/google-login-button.tsx`, `apps/admin/src/components/customer-auth/login-form.tsx` | Gemini added the Google entrypoint and consumes the same-origin probe/navigation contract; no token exchange or provider URL is constructed in UI. |
| `apps/admin/src/lib/server/workspace-env.ts` and Admin server entrypoints | Ensure local Admin routes read the workspace-root `.env`; production containers continue to use Compose-injected variables. |
| `scripts/config-check.mts`, `package.json` | Fixed the redacted configuration check entrypoint so Node/tsx resolves workspace ESM packages correctly. |

## External configuration required

1. In Google Auth Platform, configure Branding/consent, Audience, test users, and a Web OAuth client.
2. Add the real site origins if needed: `http://localhost:3000` and `https://phostore.shop`.
3. Add the Supabase Auth callback as the Google Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
4. In Supabase Authentication → Providers → Google, enable the native Google provider and enter the Google Client ID/Secret. Keep the secret in Supabase only.
5. In Supabase Authentication → URL Configuration, set Site URL and allowlist `/auth/callback` for every environment being tested.
6. Set `CUSTOMER_GOOGLE_OIDC_ENABLED=true` only after provider and callback configuration are verified.

## Verification

| Check | Result | Evidence |
|---|---|---|
| Typecheck | PASS | `pnpm --filter @sumistore/admin typecheck` passed after the final auth/env changes. |
| Existing Admin/customer unit tests | PASS | `pnpm --filter @sumistore/admin test` — 64/64 passed. |
| Admin production build | PASS | `pnpm --filter @sumistore/admin build` completed successfully. |
| Workspace-root env loading | PASS | A clean Admin module import with `DATABASE_URL`, `SUPABASE_URL`, and `CUSTOMER_WEB_BASE_URL` removed from `process.env` reloaded them from the root `.env`; `/api/ready` returned `200 ready`. |
| Google client helper contract | PASS | URL/probe tests assert same-origin navigation, relative `next`, and availability response. |
| Workspace typecheck | PASS | `pnpm typecheck` completed for all workspace projects. |
| Workspace lint | PASS | `pnpm lint` and `pnpm --filter @sumistore/admin lint` completed without errors. |
| Full workspace test suite | PASS | Fresh `pnpm test` completed with exit code 0; database (including Google identity idempotency/conflict), API, worker, bot, fulfillment, customer, and Admin suites passed. |
| Config check script | PASS | `pnpm config:check` now completes and reports redacted local configuration status. |
| Google start unit test | PASS after implementation | Asserts Supabase origin, `provider=google`, callback, and S256 challenge. |
| Provider broker reachability | PASS (read-only) | Supabase returned `302` to Google and exposed `redirect_uri=https://<project-ref>.supabase.co/auth/v1/callback` for the local authorize request. |
| Local Google availability probe | PASS | `GET /api/customer/auth/google/start?probe=1&next=/account` returned HTTP 200. |
| Local Google authorize start | PASS (read-only) | Fresh request returned HTTP 307 to Supabase `/auth/v1/authorize?provider=google`, with S256 challenge, `redirect_to=http://localhost:3000/auth/callback`, and an HttpOnly `customer_google_pkce` cookie. |
| Browser Google start | PASS (start only) | Chrome rendered the Gemini-owned `/login` button; clicking it reached the real Google sign-in page through Supabase. No credentials were entered. |
| Local identity schema | PASS | Local PostgreSQL contains `customer_identities`/`customer_auth_sessions`; provider constraint includes `SUPABASE`, `GOOGLE`, `TELEGRAM_OIDC`, and `TELEGRAM_BOT`. Production schema remains unverified. |
| Email regression | NOT_RUN | Requires a real Supabase email account and confirmation/reset delivery. |
| Telegram regression | NOT_RUN | Existing unit coverage remains; live browser/OIDC verification is separate. |
| Google browser flow | NOT_RUN | Browser access host reported unavailable in this session; no Google account credentials were entered and no live session/customer mapping was claimed. |
| Identity/customer idempotency | NOT_RUN | Requires real Supabase callback or isolated repository integration tests. |
| Admin boundary/IDOR | NOT_RUN in this change | Existing server authorization must be rerun in the workspace suite. |

The Google button and presentation states remain Gemini-owned UI work. The current UI consumes `docs/CUSTOMER_GOOGLE_AUTH_UI_CONTRACT.md` through `google-login-button.tsx`; it uses the same-origin probe and navigation route and does not implement callback/token exchange.

The current workspace `.env` has the feature flag enabled for local probing. Because the real browser gate was not completed, keep the production flag disabled and do not treat the local flag as live approval; restart the server whenever `.env` changes.

## Security and rollback

The callback accepts a Supabase-issued code only, exchanges it with the short-lived HttpOnly PKCE verifier, and stores only encrypted server-side tokens. Google identity subjects are stored separately from the Supabase UUID and Telegram identities. No order, payment, or fulfillment ownership is changed by login.

Rollback is to disable `CUSTOMER_GOOGLE_OIDC_ENABLED` and revert the code/migration in a reviewed deployment. Do not reset the database or rotate/delete provider secrets as part of this change.

## Final gate

**NO-GO for live Google Login** until a real browser test proves:

`Google → Supabase callback → PhoStore callback → SSR session → API V1 identity → one correct customer_id`, with no duplicate identity/customer and no Admin access escalation.
