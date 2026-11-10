# Performance baseline (in progress)

Baseline source: `a160235`, 2026-11-10. Environment: Windows, Node 22.13.1, pnpm 10.34.5, Docker PostgreSQL 16 local. No access to the VPS, private shared-proxy override or Supabase production metrics is assumed.

Reproduction after building workspace dependencies:

```powershell
node tests/performance/benchmark.mjs --label=before --samples=30 --rtt=0
node tests/performance/benchmark.mjs --label=before --samples=30 --rtt=10
```

The benchmark creates a guarded local isolated schema using real migrations and 527 products / 111 categories / 10,527 audit rows, then drops that schema. Fixtures are test-only. It records warm p50/p95, mean, sequential throughput, SQL round trips, rows/bytes returned, client query elapsed time, pool acquisition, heap and event-loop delay. p99 is emitted only at 100+ samples. RTT injection is an explicit per-query delay and is not a Supabase measurement. Fastify `inject` includes the route/repository but uses a test identity and excludes the real Auth service, Next BFF and Nginx.

Before/after numbers and query plans will be stored in `evidence/*.json`. No target is marked achieved before those commands run. Target proposals: warm /start server-side p95 <1s before Telegram send, catalog p95 <1.5s, common API reads p95 <500ms, representative FULL sync <120s. Live transport/region/connection-budget targets remain unverified until measured from the VPS.

## Measured results — 2026-11-10

Raw before/final-after evidence is in `evidence/before-rtt{0,10}.json` and
`evidence/after-rtt{0,10}.json`. Each action has 30 warm sequential samples with
zero errors; these are repository/route measurements, not concurrent capacity
or Telegram/browser end-to-end latency. The before state is `a160235`; after
includes the checkout optimization and migration 0029. Source hashes are in JSON.

| Action                        | Before p95 ms | After p95 ms | Queries/action before → after |
| ----------------------------- | ------------: | -----------: | ----------------------------- |
| Bot categories repository     |         47.14 |        11.21 | 1 → 1                         |
| Bot products repository       |         62.99 |        12.63 | 1 → 1                         |
| Bot detail repository         |         14.35 |        10.83 | 1 → 1                         |
| Checkout snapshot             |         42.34 |         3.42 | 4 → 2                         |
| Admin products Fastify inject |         42.89 |        20.91 | 1 → 1                         |
| Admin statistics repository   |         32.04 |        13.97 | 1 → 1                         |
| Admin health repository       |          1.62 |         1.63 | 2 → 2                         |

Checkout result bytes/action fell from about 313,049 to 24,877. With the explicit
10 ms/query artificial delay, checkout p95 was 109.99 → 32.05 ms and Admin products
61.41 → 34.78 ms. Windows timer scheduling means actual inserted delay can exceed
10 ms; this does not establish the VPS's RTT. Detail under this delay was
34.42 → 34.06 ms, so no meaningful network-latency improvement is claimed there.

Fresh legacy/current FULL benchmark (`evidence/catalog-{legacy,bulk}-rtt{0,10}.txt`)
replayed the historical implementation from revision `a384fe1` and the current
worktree against separate isolated PostgreSQL schemas. Both completed 527 products
/ 111 categories / six pages with exact inserted count 527:

| Implementation / condition    | Elapsed ms | Persist ms | SQL queries | Heap MB | Outcome   |
| ----------------------------- | ---------: | ---------: | ----------: | ------: | --------- |
| Legacy per-row / local        |      1,278 |      1,250 |       1,711 |      14 | SUCCEEDED |
| Bulk current / local          |        182 |        121 |          41 |      11 | SUCCEEDED |
| Legacy per-row / +10 ms/query |     26,650 |     26,413 |       1,711 |      11 | SUCCEEDED |
| Bulk current / +10 ms/query   |        754 |        478 |          41 |      11 | SUCCEEDED |

The current implementation uses 41 calls because each transaction statement
refreshes `SET LOCAL statement_timeout`/`lock_timeout` from the remaining deadline;
it remains O(chunks), versus 1,711 calls in the legacy run. The artificial RTT is
inserted before each PostgreSQL call and is not a VPS measurement. Supplier fetch
time was below 1 ms in these synthetic fixtures, so these runs isolate persistence
cost rather than upstream latency.

The same benchmark can exercise the real grammY handlers with a test-only Telegram
transport (`--bot=true`). With 30 warm samples and no injected delays, `/start`
first-send p95 was 4.9 ms and catalog callbacks were 16.0–23.4 ms. With 10 ms
before each isolated PostgreSQL call plus 25 ms per Telegram transport call,
first-send p95 was 33.8 ms for `/start` and 81.0–92.8 ms for callbacks; callback
ACK p95 stayed 31.6–32.0 ms because ACK is issued before catalog reads. These
figures are local Docker/Windows measurements with synthetic delay, not Telegram,
Supabase or VPS measurements. Real auth/BFF/browser paths, pool saturation and VPS
metrics remain unverified.

The historical handler comparison now runs the same 30-sample benchmark against
the clean `a160235` checkout (the pre-audit worktree) and the current worktree.
Both use 527 products / 111 categories and the same isolated PostgreSQL migrations.
The table reports first response/send p95, excluding Telegram network time unless
the synthetic transport delay is explicitly enabled:

| Handler                         | Legacy p95 ms | Current p95 ms | Legacy → current |
| ------------------------------ | ------------: | -------------: | ---------------- |
| `/start`                        | 10.87         | 4.94           | 54.5% faster     |
| Home callback                   | 10.59         | 3.25           | 69.3% faster     |
| Categories callback             | 88.05         | 17.55          | 80.1% faster     |
| Products callback               | 82.80         | 16.20          | 80.4% faster     |
| Pagination callback             | 103.57        | 16.02          | 84.5% faster     |
| Detail callback                 | 21.23         | 23.35          | 10.0% slower     |
| Orders callback                 | 7.81          | 4.77           | 38.9% faster     |

At the synthetic `+10 ms` DB-call / `+25 ms` Telegram-call condition, current
catalog callback p95 was 125.4–125.9 ms versus 155.5–188.8 ms in the legacy run;
the detail callback was 125.9 ms versus 140.5 ms. This is a controlled sensitivity
comparison, not a VPS RTT estimate. Raw reports are
`evidence/bot-legacy-a160235-rtt0.json`, `evidence/bot-legacy-a160235-rtt10.json`,
`evidence/bot-current-rtt0.json` and `evidence/bot-current-rtt10.json`.

Reproduce the FULL comparison sequentially after building workspace dependencies:

```powershell
$env:CATALOG_BENCHMARK_RTT_MS='0'
pnpm --filter @sumistore/catalog exec tsx src/catalog.benchmark.ts --legacy
pnpm --filter @sumistore/catalog benchmark
$env:CATALOG_BENCHMARK_RTT_MS='10'
pnpm --filter @sumistore/catalog exec tsx src/catalog.benchmark.ts --legacy
pnpm --filter @sumistore/catalog benchmark

# Handler-level isolated transport benchmark (run after workspace build)
node tests/performance/benchmark.mjs --label=bot-current --samples=30 --rtt=0 --bot=true
node tests/performance/benchmark.mjs --label=bot-current --samples=30 --rtt=10 --telegram-ms=25 --bot=true

# Historical comparison: copy the benchmark into a clean a160235 worktree,
# build that worktree, then run the same two commands with labels bot-legacy-a160235-rtt0/rtt10.
```

The legacy mode requires Git history containing `d99792e` and its parent. It
loads that exact historical source into a checked temporary directory and removes
it afterward. Both modes apply current migrations to a new guarded local schema;
neither mode is a production benchmark or a provider latency test. Each table row
above is a single FULL run, not a p95 estimate.
