# Customer Telegram OIDC flow fix

## Root cause

The previous implementation in `apps/admin/src/lib/server/customer-auth.ts` built a direct Telegram authorization URL from `CUSTOMER_TELEGRAM_OIDC_*`, then sent that provider code to Supabase `auth/v1/token?grant_type=pkce`. Those are different issuers and cannot share an exchange.

The fixed flow starts at Supabase `auth/v1/authorize` with `provider=custom:telegram` and `redirect_to=https://phostore.shop/auth/callback`. The callback accepts only the resulting Supabase code and exchanges it with the PKCE verifier stored in an HttpOnly cookie. Email signup/recovery continue using their existing state table and exchange path.

## Files changed

- `apps/admin/src/lib/server/customer-auth.ts`: Supabase-only Telegram authorization URL, app PKCE verifier, fail-closed callback exchange.
- `apps/admin/src/app/api/customer/auth/telegram/start/route.ts`: 302 redirect and verifier cookie.
- `apps/admin/src/app/auth/callback/route.ts`: Telegram callback handling and provider error rejection.
- `packages/config/src/index.ts`: removed unused direct-provider URL/client-id/redirect-uri settings.
- `docs/customer-auth/CUSTOMER_AUTH_CONTRACT.md`, `docs/customer-auth/AUTH_SETUP.md`: updated runtime contract.
- `apps/admin/src/lib/customer-auth.test.ts`: regression coverage for provider URL and redirect safety.

No Admin, Bot, Worker, payOS, fulfillment or production database behavior was changed.

## Current status

Automated local tests and typecheck are required before merge. Real Supabase provider settings, callback allowlists and a Telegram test account are external prerequisites; until browser E2E passes, Telegram remains **NO-GO for live login**.
