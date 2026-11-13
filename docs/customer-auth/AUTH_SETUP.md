# Customer Auth setup

Set `DATABASE_URL` (the only runtime PostgreSQL variable), `SUPABASE_URL`, and the public Supabase anon key (`SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Production must set a random 32-byte `CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64`; development has a deterministic fallback only for local testing. Optional `CUSTOMER_SESSION_TTL_SECONDS` defaults to one hour.

Email signup, resend-confirmation, and password recovery use server-generated one-time state plus PKCE. The corresponding Supabase email redirect must allow `/auth/callback`; the callback consumes the state once and exchanges the returned `code` with `grant_type=pkce` before creating the PhoStore session.

The optional `/api/customer/auth/telegram/link/confirm` bridge is server-to-server only. If it is used instead of the Bot's direct database callback, set `CUSTOMER_BOT_LINK_CONFIRM_SECRET` to a random value of at least 32 characters and send an HMAC-SHA256 hex signature over `${token}.${telegramUserId}` in `x-customer-bot-link-proof`. The normal grammY Bot path verifies `ctx.from.id` and calls the repository transaction directly.

Apply `supabase/migrations/0038_customer_auth_identity.sql` only through the normal reviewed migration process. It has not been applied by this task.

Migration 0038 performs an idempotent `TELEGRAM_BOT` identity backfill from existing `customers.telegram_user_id` values and creates one-time Bot link challenge storage. It does not rewrite orders or payment ownership.

Telegram requires a verified Supabase Custom OIDC provider and real operator-supplied values for `CUSTOMER_TELEGRAM_OIDC_ENABLED`, `CUSTOMER_TELEGRAM_OIDC_AUTHORIZATION_URL`, `CUSTOMER_TELEGRAM_OIDC_CLIENT_ID`, and `CUSTOMER_TELEGRAM_OIDC_REDIRECT_URI`, plus matching callback allowlists in Supabase and BotFather. No production credentials belong in source, logs, or documentation.

For Bot linking, the Customer UI first calls `POST /api/customer/auth/telegram/link` with its CSRF token, then opens the returned `link_<token>` payload through the Bot deep-link URL. The running Bot handles `/start link_<token>` using the verified `ctx.from.id` and consumes the challenge exactly once. The API's public confirm route is a bearer-token endpoint; keep the payload private and let the Bot call it only from that handler.
