# Customer Auth setup

Set `DATABASE_URL` (the only runtime PostgreSQL variable), `SUPABASE_URL`, and the public Supabase anon key (`SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Keep `SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_URL` on the same project. Production must set a random 32-byte `CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64`; development may use its generated local key. Optional `CUSTOMER_SESSION_TTL_SECONDS` defaults to one hour.

Email signup, resend-confirmation, and password recovery use server-generated one-time state plus PKCE. The corresponding Supabase email redirect must allow `/auth/callback`; the callback consumes the state once and exchanges the returned `code` with `grant_type=pkce` before creating the PhoStore session.

The optional `/api/customer/auth/telegram/link/confirm` bridge is server-to-server only. If it is used instead of the Bot's direct database callback, set `CUSTOMER_BOT_LINK_CONFIRM_SECRET` to a random value of at least 32 characters and send an HMAC-SHA256 hex signature over `${token}.${telegramUserId}` in `x-customer-bot-link-proof`. The normal grammY Bot path verifies `ctx.from.id` and calls the repository transaction directly.

Apply `supabase/migrations/0038_customer_auth_identity.sql` only through the normal reviewed migration process. It has not been applied by this task.

Migration 0038 performs an idempotent `TELEGRAM_BOT` identity backfill from existing `customers.telegram_user_id` values and creates one-time Bot link challenge storage. It does not rewrite orders or payment ownership.

Telegram requires a verified Supabase Custom OIDC provider and `CUSTOMER_TELEGRAM_OIDC_ENABLED=true`, plus matching callback allowlists in Supabase and BotFather. Keep `CUSTOMER_BOT_LINK_CONFIRM_SECRET` server-only and set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` to the public username of the active bot. The application starts only at Supabase `/auth/v1/authorize?provider=custom:telegram`; Telegram client credentials are configured only in Supabase and never in Next.js, logs, or documentation.

Google Login uses Supabase's native `google` provider. Configure the Google OAuth Web client in Google Cloud with the Supabase Auth callback (`https://<project-ref>.supabase.co/auth/v1/callback`), then enable Google in Supabase Authentication → Providers and add the application callback (`http://localhost:3000/auth/callback` and/or `https://phostore.shop/auth/callback`) to Supabase's redirect allowlist. Keep the Google client secret in Supabase only. The Customer UI starts the flow by navigating to `/api/customer/auth/google/start?next=/account`; it must not call Google directly or exchange a Google code. Keep `CUSTOMER_GOOGLE_OIDC_ENABLED=false` until provider configuration and a real browser flow have been verified.

For Bot linking, the Customer UI first calls `POST /api/customer/auth/telegram/link` with its CSRF token, then opens the returned `link_<token>` payload through the Bot deep-link URL. The running Bot handles `/start link_<token>` using the verified `ctx.from.id` and consumes the challenge exactly once. The optional HTTP confirm bridge is internal server-to-server only and requires the configured HMAC proof; it is not a public bearer-token endpoint.
