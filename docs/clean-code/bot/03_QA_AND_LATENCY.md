# Bot QA and latency evidence

## Isolated checks

| Check | Result |
| --- | --- |
| `pnpm --filter @sumistore/customer build` | Pass |
| `pnpm --filter @sumistore/bot build` | Pass |
| Customer typecheck | Pass |
| Bot typecheck | Pass |
| Prettier check on touched TS files | Existing style warnings remain; no new formatting-only churn was committed |
| Customer tests | 13 passed, 0 failed |
| Bot tests (`tsx --test src/*.test.ts`) | 73 passed, 0 failed |
| Workspace isolated suite (`pnpm test`) | Previous isolated run passed; current Bot 73, Customer 13. API/Worker counts are unchanged from their service commits. |

The tests use isolated local fixtures and intercepted Telegram transports. They cover commands, callback grammar, stale/foreign buttons, duplicate updates, owner checks, navigation serialization, 403/429/error rendering, checkout/QR `sendPhoto` behavior, failed photo-send uncertainty, payment status callbacks, and the single-sentinel order read. No real Telegram, payOS, supplier, or production database effect was used.

## Query and timing evidence

The old `/orders` path read five rows and then read the next page to determine `hasNext`, so a full page required two order-list repository reads. The new concrete repository path emits one `ordersWindow` read with six rows; the sixth row is the sentinel. The regression test asserts exactly one such read. `orderopen` also now performs one owner-scoped link lookup instead of a resolution read followed by link issuance. Link issuance now uses one revoke and one insert for the whole page; the customer regression test checks the arrays contain all requested orders.

The bot's existing isolated trace records `dbQueryCount`, query totals, update duration and phase timings. Representative local traces after the change included:

- `/orders` command: `ordersWindow` repository phase completed in about 3–23 ms in the fixture run; the complete update was about 34 ms in one run.
- Order callbacks: complete updates were about 7–12 ms in the fixture run, excluding deliberately injected provider delays.

These values are local fixture observations, not production p50/p95 claims. A before/after production or staging percentile benchmark was not run because no approved live bot token, production database, or staging traffic source was provided. Mark live latency verification **NOT VERIFIED**.

## Reproduction

```powershell
pnpm --filter @sumistore/customer build
pnpm --filter @sumistore/customer test
pnpm --filter @sumistore/bot build
pnpm --filter @sumistore/bot test
pnpm exec prettier --check apps/bot/src/bot.ts apps/bot/src/p03.test.ts packages/customer/src/index.ts
```
