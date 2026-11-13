# Codex Customer Auth QA

## Automated checks

- `pnpm typecheck`: **PASS** across all 16 workspace projects.
- `pnpm build`: **PASS**; Next.js compiled and generated 26 pages. Only the existing `outputFileTracingIgnores` deprecation and Node `punycode` warning remain.
- Root lint and Admin lint: **PASS**.
- Admin tests: **43 passed** (including Supabase `custom:telegram` start, customer rate-limit, Telegram nonce, and Bot-link proof tests).
- Bot tests: **74 passed** (including the `/start link_<token>` identity-binding test).
- Database tests: **21 passed**, including the 0038 isolated migration/backfill/challenge test.
- API tests: **75 passed**.
- Worker tests: **52 passed**.
- Full `pnpm test`: **exit code 0** across the workspace.
- `git diff --check`: **PASS**.
- PostgreSQL-backed application rate buckets cover login, registration, recovery resend, Telegram start, and Bot-link endpoints; Bot-link challenges are hashed, single-use, expiring, and conflict-safe.

## Verification status

- Email/Auth wiring: **CONDITIONAL GO** — server routes, encrypted session storage and identity provisioning are implemented; live Supabase confirmation/reset email delivery requires operator configuration and a real test account.
- Telegram OIDC: **NO-GO for live login** — the mixed direct-Telegram/Supabase flow has been removed and the app now starts at Supabase `custom:telegram`; provider availability, callback allowlist, claim mapping and browser verification still require operator/browser QA.
- Bot history mapping: **CONDITIONAL GO** — migration backfills stable `TELEGRAM_BOT` identities and the `/start link_<token>` confirmation path binds `ctx.from.id`; migration and a real Bot/database run remain required before production GO.
- Admin regression: **CONDITIONAL GO** — `/admin/**` remains protected and `/admin/login` is separated; automated Admin checks and local HTTP guards pass, but browser E2E is unavailable in this environment.

No production migration, deployment, payment, purchase, Telegram message, or credential use was performed.

## UI handoff

Gemini may implement the Customer UI against `CUSTOMER_AUTH_CONTRACT.md`. Customer routes may call the documented BFF endpoints and must render pending verification, expired-session, rate-limit, provider-unavailable, and conflict states. Telegram login must remain visibly unavailable while the provider is unverified; the UI must not treat a `503 TELEGRAM_LOGIN_UNAVAILABLE` response as a successful login. Security-owned server auth, callback, database repository, and migration files remain outside the UI scope.
