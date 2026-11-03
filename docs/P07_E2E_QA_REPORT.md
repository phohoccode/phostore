# P07 End-to-End QA Report

Date: 2026-11-03. Secrets and provider payloads were not printed.

## Commands and evidence

| Check | Exit / result | Evidence |
|---|---:|---|
| `docker compose -f compose.production.yml config` | 0 / PASS | Production scaffold interpolates with placeholder values; no remote deployment performed |
| `docker build -f Dockerfile .` | 0 / PASS | Clean multi-stage image build completed; runtime uses non-root `app` |
| `pnpm --filter @sumistore/admin build` | 0 / PASS | Next production build completed; this is build evidence, not browser auth evidence |
| `pnpm --filter @sumistore/admin typecheck` | 0 / PASS | Run after the build generated `.next/types` |
| `pnpm --filter @sumistore/admin test` | 1 / FAIL | 7 pass, 3 fail: login and CSRF setup expected a synthetic 200 but the real backend membership check returned 401 |
| `pnpm -r --filter '!@sumistore/admin' test` with loopback PostgreSQL | 0 / PASS | Package scripts report 128 passed, 0 failed across database, config, security, supplier, catalog, customer, payment, payOS, fulfillment, API, bot and worker |
| API tests with `.env` loaded | 0 / PASS | 18 tests, including read model, session store, auth denial and redaction |
| Admin-server tests | 0 / PASS | 9 tests, including aliases, encryption, rotation, revocation and CSRF/Origin |
| `pnpm lint` / `pnpm format:check` / `git diff --check` | 0 / PASS | Codex-owned checks clean |
| `node --env-file=.env tests/smoke.mjs` | 0 / PASS | Health/readiness and anonymous admin denial |
| `node --env-file=.env tests/p03-local.mjs` | 0 / PASS | Real local read model; no upstream call or synthetic customer write |
| `pnpm live:read-only -- --live-read-only` with temporary consent | 0 / PASS | Four Partner GET endpoints returned `status=ok`; only endpoint/status/time/count summaries emitted |
| `node --env-file=.env tests/p02-live.mjs --live-read-only` with temporary consent | 0 / PASS | 6 pages, 501 products, local total 509; product detail and balance schema sync passed; shop overrides preserved |

## Negative and boundary evidence

- API anonymous, forged-header, invalid-input, stale-version and non-admin membership cases return the expected safe denial/status classes.
- Admin-server session cookies contain no token plaintext; logout/revocation, TTL, rotation and session-bound CSRF tests pass.
- Bot tests enforce `ctx.from.id`, private-chat ownership, callback HMAC, allowlist and rate limits.
- Payment and fulfillment tests cover duplicate/late/mismatched TEST events, encrypted delivery, ambiguous supplier outcomes, lease fencing and no blind retry. They do not prove live provider behavior.
- Local catalog sync defaults rows to unpublished; the post-sync database had 509 rows and 0 sellable rows. No product was published to make the dashboard look populated.

## Blocked / not run

- Browser login/logout/refresh against a valid Supabase Auth account and active local `admin_users` membership.
- Browser-origin CORS/CSRF flows through a running Next + API + PostgreSQL stack after the Admin security patch.
- Live Telegram polling or message delivery.
- Live payOS transfer, supplier POST/history lookup or production fulfillment.
- Remote migration, VPS deployment and production rollback drill.
- Full production Compose runtime smoke was not accepted as release evidence; the attempted local run was cleaned up after the command timeout before a complete health transcript was captured.

The Admin test failures are evidence of the current integration mismatch, not permission to restore a password-anything or demo fallback.
