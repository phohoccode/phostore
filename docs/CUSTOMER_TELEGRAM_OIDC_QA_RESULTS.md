# Telegram OIDC QA results

## Isolated checks

- Customer auth regression tests cover Supabase `custom:telegram` authorization and reject direct Telegram URL construction.
- `git diff --check` passes.
- No Telegram client secret, provider code, JWT or cookie is logged or returned to the client by the changed routes.

## Browser/provider checks

**BLOCKED / NO-GO:** a real Telegram test account and verified Supabase/BotFather configuration were not available to this run. The operator must verify the Supabase custom provider, Supabase redirect allowlist, BotFather redirect URI (`/auth/v1/callback`) and the final app callback (`/auth/callback`) in a real browser before enabling live login.
