# P16 QA matrix

| Check | Coverage | Result |
| --- | --- | --- |
| Admin typecheck | `pnpm --filter @sumistore/admin typecheck` | PASS |
| Admin unit tests | `pnpm --filter @sumistore/admin test` | PASS, 3 tests |
| Browser auth + routes | 10 routes x 1440px | PASS |
| Browser responsive | 10 routes x 390px | PASS; no horizontal overflow |
| Browser populated product flow | Catalog sync fixture in isolated DB; price/title save, reload and validation | PASS |
| Browser settings flow | Maintenance toggle save and reload in isolated DB | PASS |
| Browser keyboard/mobile flow | Mobile menu, search clear, protected route | PASS |
| HTTP errors | 403, 404, 422, 503 on customer API | PASS; retry and recovery |
| Network failure | customer API abort | PASS; retry and recovery |
| API/network evidence | request status and console capture | PASS; no pageerror, expected HTTP error logs only |
| Production/live calls | supplier POST, payment POST, refund, Telegram | NOT_RUN by design |

Command: `pnpm exec tsx apps/admin/__tests__/p16-browser.mjs` with isolated test schema and test-only runtime flags. Evidence JSON and screenshots are under `.qa-artifacts/sequential-route-qa/p16-admin-ui-cleanup/`. The run recorded 30 passing actions.

Interactions covered by source and existing QA: filters, search, pagination, refresh, customer drawer, wallet refresh, settings save/reload, bot content permissions/conflict, payment/fulfillment drawers and retry controls. Browser suite intentionally does not mutate production data.
