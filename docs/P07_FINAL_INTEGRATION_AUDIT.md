# P07 Final Integration Audit

Date: 2026-11-03 (Asia/Saigon)

This is a source-and-execution audit. Existing PASS reports were checked against the current files. `apps/admin/**` is Gemini-owned and was inspected, built and tested but not edited by Codex.

## Decision

**NO-GO for production.** The Codex backend read model and TEST workflow are usable locally, but Gate A has a critical Admin login fail-open path, Gate B still has runtime simulation controls in the Admin UI, Gate C has no accepted browser/provider end-to-end proof, and Gate D remains blocked pending complete stack smoke, rollback evidence and deployment sign-off.

## Gap table

| Area | Current evidence | Result | Owner / next action |
|---|---|---|---|
| API read model | PostgreSQL-backed Orders, Customers, Overview and Settings routes; 18 API tests pass | PASS (backend) | Codex maintained |
| Session crypto primitives | Opaque cookie, AES-GCM token sealing, TTL, revocation, rotation and CSRF/Origin tests; 9 admin-server tests pass | PASS (library) | Integrate only through a real provider/membership flow |
| Admin login | `apps/admin/src/lib/server/session.ts:173-180` accepts a caller token or any non-empty password when Supabase is unavailable; `:207-208` permits a role when membership API is unavailable; `:168-169` invents a refresh token | **CRITICAL FAIL** | Gemini must remove all local fallback and fail closed; see `P07_GEMINI_SECURITY_FIX_REQUEST.md` |
| Admin BFF | Browser Authorization is rejected and paths are allowlisted, but `GET catalog/sync-runs` returns `[]` at `route.ts:130-132`; login/logout lack the complete mutation-origin contract | FAIL | Gemini must remove synthetic response and enforce the shared auth contract |
| Runtime mocks | No `mock-dashboard` import under `apps/admin/src`, but demo action buttons, hardcoded bot ONLINE/time, default badges and wallet simulators remain | FAIL | Gemini must remove/disable simulation paths; see runtime audit |
| Supplier live read | Live diagnostic: four GET endpoints `ok`; full sync: 6 pages / 501 products; no provider payload logged | PASS (live GET only) | Keep read-only consent and freshness gates |
| Local catalog | 509 supplier/store rows after sync; 0 `sellable`; no automatic publish | PASS / EMPTY | Operator must approve one product through authenticated versioned PATCH before bot catalog acceptance |
| Payment and fulfillment | Existing suites prove TEST idempotency/encryption/uncertain delivery; live payOS and supplier POST remain disabled | TEST_ONLY | No live money, supplier POST or secret delivery was run |
| Telegram | Bot regression uses intercepted transport; live polling/send was not run | NOT_RUN | Operator must configure allowlist and approve a manual private-chat test |
| Browser E2E | No valid Supabase Auth browser session was exercised; Admin tests have 3 failures caused by auth expectations | BLOCKED | Gemini fixes auth, then run browser login/logout/refresh/CSRF matrix |
| Production Docker/VPS | `Dockerfile` builds the backend/admin runtime; `compose.production.yml` defines PostgreSQL, API, Admin, worker and nginx; Compose interpolation and image build pass; full runtime smoke was not accepted as release evidence | PARTIAL / BLOCKED | Run the stack smoke with real operator-managed secrets, then add backup/rollback evidence before release |

## Gate result

- **Gate A — FAIL / CRITICAL.** The current Admin server route can manufacture a bearer/session in non-production and trusts email text for the displayed role. A real Supabase token plus server-side active `admin_users` membership must be the only login path. Browser E2E is consequently blocked.
- **Gate B — FAIL.** Backend runtime has no catalog fixture fallback, but Admin runtime still contains simulated refresh/reconcile/retry/status actions and a synthetic sync-run list response. Test fixtures under `apps/admin/__tests__/fixtures` are test-only and are not the violation.
- **Gate C — PARTIAL / NOT ACCEPTED.** Backend workspace regression is green (128 tests from the package scripts), API/admin-server tests pass, live GET is green, and local catalog data is real. Admin tests are 7 pass / 3 fail, no approved product exists for a bot catalog acceptance run, and live Telegram/payment/supplier fulfillment were not run.
- **Gate D — PARTIAL / BLOCKED.** A production scaffold now exists (`Dockerfile`, `compose.production.yml`, nginx config) and the image/Compose validation passed. A complete runtime smoke, real secret injection, backup/rollback drill and deployment sign-off are still missing, so this audit remains NO-GO.

## Safety boundaries preserved

No remote migration, payOS transfer, supplier purchase, Telegram secret delivery or production deployment was performed. `PLATFORM_COMPLIANCE_BLOCKED`, `PAYMENT_RUNTIME_MODE=disabled`, `PURCHASE_RUNTIME_MODE=disabled` and publish approval gates remain in force.
