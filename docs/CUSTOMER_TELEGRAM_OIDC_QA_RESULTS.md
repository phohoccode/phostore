# Telegram OIDC QA results

## Isolated checks

- Admin auth tests: **56 passed**; database auth tests: **21 passed**.
- Workspace typecheck, Admin production build and lint: **PASS**.
- Customer auth regression tests cover Supabase `custom:telegram` authorization, browser redirect/probe behavior and reject direct Telegram URL construction.
- Session projection now returns authoritative `linkedProviders` from `customer_identities`.
- `git diff --check` passes.
- No Telegram client secret, provider code, JWT or cookie is logged or returned to the client by the changed routes.

## Browser/provider checks

**BLOCKED / NO-GO:** a real Telegram test account and verified Supabase/BotFather configuration were not available to this run. The operator must verify the Supabase custom provider, Supabase redirect allowlist, BotFather redirect URI (`/auth/v1/callback`) and the final app callback (`/auth/callback`) in a real browser before enabling live login.

Email login in the local screenshot returned `503 AUTH_PROVIDER_NOT_CONFIGURED`; the runtime is missing valid Supabase Auth configuration. This is an environment blocker, not a UI validation failure. `pnpm config:check` also currently fails on the existing workspace package export resolution (`@sumistore/config`), so production secrets/config must be checked in the deployment environment rather than inferred from this local shell.
