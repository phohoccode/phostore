# Executed evidence and limits — 2026-11-08

All application validation was local. No remote deployment, managed/production DB migration, real payment, supplier purchase/refund or Telegram customer delivery was performed. Provider-shaped calls in Compose go to TLS adapters on an internal Docker network with synthetic credentials. Registry/npm downloads are build tooling, not business-provider acceptance.

## Commands

| Command | Result | Evidence |
|---|---|---|
| `node tests/deploy/run-validation.mjs` | PASS, exit0; invokes typecheck/lint/build/test/operator in sanitized test env | [commands.json](evidence/commands.json) and individual txt logs |
| `pnpm typecheck` | PASS0 | [typecheck.txt](evidence/typecheck.txt) |
| `pnpm lint` | PASS0 | [lint.txt](evidence/lint.txt) |
| `pnpm build` | PASS0, production Next build | [build.txt](evidence/build.txt) |
| `pnpm test` | PASS0, **369 tests**, no failures | [test.txt](evidence/test.txt); 08:17:26–08:20:12 UTC |
| `node tests/deploy/run-validation.mjs --focused` | PASS0; latest lint + **4 operator tests** (separate from369) | [commands-final.json](evidence/commands-final.json), [operator-final.txt](evidence/operator-final.txt) |
| `docker compose --env-file docs/deploy-audit/evidence/compose-synthetic.env -f compose.production.yml --profile bot config --quiet` | PASS0 with synthetic config, also asserted in harness/operator suite | [compose-acceptance.json](evidence/compose-acceptance.json) |
| Same Compose `build --no-cache` | PASS0 for all4 targets; 08:16:04–08:19:43 UTC | [docker-clean-build-final.json](evidence/docker-clean-build-final.json), matching txt |
| Same Compose `build` after final packaging changes | PASS0, runtime lock139 packages | [docker-build-final.json](evidence/docker-build-final.json), matching txt |
| `node tests/deploy/build-staged.mjs` | PASS0, clean-index **no-cache** build of all4, excludes concurrent UI edits;08:39:48–08:41:57UTC | [docker-staged-build.json](evidence/docker-staged-build.json), matching txt |
| `node tests/deploy/build-staged.mjs --cached` | PASS0 after equivalent regex lint cleanup; final clean release input hashes recorded | [docker-staged-final-build.json](evidence/docker-staged-final-build.json), [build-inputs.json](evidence/build-inputs.json) |
| `docker build --target qa -t sumistore-qa:deploy-local-20261108 .` | PASS0, test-only helper | [docker-qa-build.json](evidence/docker-qa-build.json) |
| `node tests/deploy/compose-acceptance.mjs` | PASS_ISOLATED0; latest image IDs stored with result | [compose-acceptance.json](evidence/compose-acceptance.json), [compose-run-final.json](evidence/compose-run-final.json), [compose-services.txt](evidence/compose-services.txt) |
| `node deploy/inspect-images.mjs --release=deploy-local-20261108` | PASS0, all4 non-root Node production paths +0027 manifest | [images.json](evidence/images.json) |
| `node tests/deploy/image-security.mjs` | PASS0; actual local secret values scanned silently through metadata/history/layers/static output; no findings | [image-security.json](evidence/image-security.json) |
| Admin client bundle scan in network-none container | PASS0,62 static files,0 internal api:3001 origin matches | [browser-bundle.json](evidence/browser-bundle.json) |
| `node --check deploy/*.mjs` (each file), `pnpm exec eslint deploy --global process --global console --global Buffer --global URL --global AbortSignal --global fetch` | PASS0 for all scripts; explicit Node globals, no lint-disable waiver | [deploy-script-checks.json](evidence/deploy-script-checks.json) |
| `pnpm audit --prod --json` | **FAIL1 security gate**,30 advisories:3critical/12high/13moderate/2low | [dependency-audit-command.json](evidence/dependency-audit-command.json), [dependency-audit.json](evidence/dependency-audit.json) |
| `git diff --check`, script syntax and scoped secret scan | Final result recorded separately before commit | `evidence/final-checks.json` |

The369 count is the actual shared working-tree suite, which includes the pre-existing login UI test; it is not a claim that the unrelated UI is committed. The clean-index Docker build/browser rerun separately verifies the deployment release without that UI. The root runner exports NODE_ENV=test, APP_ENV=test, disabled payment/purchase/polling/consent/bootstrap, one verified local DB URL, and excludes inherited provider secrets. Build alone uses NODE_ENV=production. Tests use isolated schemas, never reset shared public data.

Host tooling: Node22.13.1, pnpm10.34.5, Docker client/server29.1.3, Compose5.0.0-desktop.1, Linux/x86_64 engine; runtime Node22.23.4. See [environment.json](evidence/environment.json). Compose v2-compatible syntax is used; older plugin versions were not separately tested. `build-inputs.json` contains exact staged source hashes, including committed login source and excluding its uncommitted replacement; the final acceptance records this sourceHash and immutable image IDs at start/end.

Final clean-release Compose/browser run: **08:43:13–08:45:21UTC**, PASS_ISOLATED, sourceHash `a3bb9f2a2ea7ede2ae7f6e14bf7a8ba2ce262c80672563137b46db0e0f2e64ac`. Test teardown completed; only the pre-existing local PostgreSQL remained running.

## Actual production-image acceptance

| Gate | Status / observed behavior |
|---|---|
| All4 production entrypoints | PASS_ISOLATED; API/Admin/Worker run; disabled Bot exits0; enabled test-only Bot polling is healthy |
| Disabled startup effects | PASS; pending purchase fixture stays unprocessed, Worker purchase/delivery/recovery/catalog DISABLED; provider writes0 |
| Container preflight | PASS_CONFIG in image with no network; database/DNS/provider connectivity explicitly NOT_RUN |
| Admin SSR/login/BFF | PASS browser1440: actual login form → BFF → TLS Auth adapter → real PostgreSQL session → Fastify orders200 `{data,requestId}` |
| P10 browser/static | PASS at1440/390; V1/V2 owned entitlement download200, matching ZIP hashes, no page errors/overflow; invalid CSRF403 |
| Ingress | PASS login/APIready/session200; anonymous session is `{data:{authenticated:false}}`; direct public admin/raw ready404; static JS200 |
| Authentication | Anonymous direct Fastify admin401, no protected data |
| payOS path | GET404 (POST-only); malformed POST503 with payments disabled; no signed production evidence fabricated |
| Operator smoke tool | Actual `node deploy/smoke.mjs --base-url=http://127.0.0.1:8080` PASS, read-only paths only |
| Test provider flow | Exactly1 supplier POST and1 ZIP document on internal adapter; V1 fixture preprepared, V2 bought/delivered by real Worker; payment writes0 |
| API restart/DNS/replacement | PASS; disconnect API network → Adminready503; recreate API and Docker DNS re-resolution → ready200/webhookGET404 |
| DB/schema failures | PASS; missing0027 or changed0026 → readiness503; DB stopped → ready503/health200 and Worker not-ready; restored DB → recovery |
| Worker/Bot restart | PASS; fixture supplier/ZIP counts do not increase |
| Invalid env/webhook conflict | PASS fail-closed; missing fulfillment keys refuses enabled Worker; polling rejects existing webhook, deleteWebhook0 |
| Restore | PASS isolated dump/restore+same historical keyring decrypts2 ciphertexts V1/V2; financial states unchanged |
| Financial regression | PASS isolated P08/P09 ten-worker races, P17D row-contention/unknown/crash boundaries, P16 recovery, P17 refund/ownership, payOS signature suites; see test.txt |
| Real provider/TLS/Supabase/VPS | NOT_RUN; adapters are not independent provider evidence |
| Full P17 A01–A20/browser soak/load/ARM64 | NOT_RUN in this deployment mission; only the browser paths above were exercised |

Compose metrics record supplierPosts1, telegramDocuments1, telegramMessages3, paymentWrites0, deleteWebhook0, unexpected0 on the **fixture transport**. These are not LIVE sends/purchases. All test containers/volumes belong to randomly named disposable projects and are torn down; the existing local DB is preserved.

Browser evidence: [Admin desktop](evidence/browser-admin-desktop.png), P10 [1440 V1](evidence/browser-p10-1440-old.png)/[V2](evidence/browser-p10-1440-current.png), [390 V1](evidence/browser-p10-390-old.png)/[V2](evidence/browser-p10-390-current.png). Screenshots use isolated synthetic identities/orders, no real credentials or token-bearing browser chrome. Redacted request methods/paths/codes are in compose-acceptance.json.

## Measurements and operational limits

Linux amd64 application images: Docker `image inspect .Size` roughly62–67MB (exact bytes in images.json); Docker Desktop `image ls` accounts around250–278MB each including expanded/shared content. Do not add both measurements or compare them as equivalent. Test-only QA remains about1.14GB. Old image strategy was about1.14GB/service. Cache/disk numbers are local Docker Desktop measurements, not remote registry transfer sizes.

One earlier short acceptance sample: API27.86MiB, Admin56.52MiB, Bot24.35MiB, Worker25.71MiB, ingress12.17MiB; exact final sample is `compose-acceptance.json.resources`. Fixture DB/provider/gateway are separate test overhead. Not a sustained load/peak measurement. Application Compose caps total1984MiB; allow OS/Docker/host proxy/cache/build overhead. Estimated runtime VPS2vCPU/4GB/30GB, builds4vCPU/8GB/40GB; validate on target. Logs capped10MB×3×5≈150MB plus daemon/host logs. Long-run growth, OOM/drain under active live load, connection saturation, cert renewal and24h soak are NOT_RUN. Local Docker disk usage includes unrelated/old images and cache; no destructive pruning was performed.

## Failed attempts preserved

- First Linux build failed Next prerender (`useContext`) under development NODE_ENV; corrected explicit production Admin build. Next14 tracing root belongs under experimental. Later no-cache build passed.
- First lint attempt found a test import issue; fixed. Original attempt logs remain.
- Compose attempts01/02 failed the test ingress network and an incorrect test expectation (anonymous session200 versus401). Corrected test topology/contract; no auth bypass. Attempt03 passed before extra DNS/recreate coverage.
- Added lock gate initially inspected a vendor benchmark package as an installed dependency. Diagnostic log identifies `benchmarks@1.0.0`; corrected package-root traversal and added positive/negative regression. Final build verifies139 installed external roots; no dependency version was loosened.
- PowerShell output initially used UTF16 for redirected JSON; evidence text is normalized to UTF8 before commit. This was a report-reader error, not a hidden passing application command.

No failure is erased by a rerun. F08 remains an explicit failed gate. Image scanning tests known configured values and sensitive paths; it is not a complete SBOM/CVE assessment or proof that every possible secret pattern is absent.
