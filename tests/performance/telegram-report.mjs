import { readFile, writeFile } from 'node:fs/promises';
const read = async (label) =>
  JSON.parse(await readFile(`docs/performance/evidence/telegram-${label}.json`, 'utf8'));
const before = await read('before'),
  after = await read('after');
const largeBefore = await read('before-large'),
  largeAfter = await read('after-large');
const loadBefore = await read('before-c10'),
  loadAfter = await read('after-c10');
const queue = await read('queue');
const load5 = await read('after-c5');
const f = (x) => Number(x).toFixed(2);
const by = (run, action) => run.results.find((r) => r.action === action);
const latency = before.results
  .map((b) => {
    const a = by(after, b.action);
    return `| ${b.action} | ${b.n}/${a.n} | ${f(b.visibleMs.p50)} / ${f(a.visibleMs.p50)} | ${f(b.visibleMs.p95)} / ${f(a.visibleMs.p95)} | ${f(b.visibleMs.p99)} / ${f(a.visibleMs.p99)} | ${f(b.errorRate * 100)} / ${f(a.errorRate * 100)} |`;
  })
  .join('\n');
const breakdown = before.results
  .map((b) => {
    const a = by(after, b.action);
    return `| ${b.action} | ${b.dbQueryCount.p50}/${a.dbQueryCount.p50} | ${f(b.dbQueryTotalMs.p50)} / ${f(a.dbQueryTotalMs.p50)} | ${f(b.dbAcquireTotalMs.p95)} / ${f(a.dbAcquireTotalMs.p95)} | ${f(b.telegramMs.p95)} / ${f(a.telegramMs.p95)} | ${b.action === 'start' ? 'N/A' : `${f(b.ackMs.p95)} / ${f(a.ackMs.p95)}`} |`;
  })
  .join('\n');
const scale = largeBefore.results
  .map((b) => {
    const a = by(largeAfter, b.action),
      lb = by(loadBefore, b.action),
      la = by(loadAfter, b.action);
    return `| ${b.action} | ${f(b.visibleMs.p50)} / ${f(a.visibleMs.p50)} | ${f(b.visibleMs.p95)} / ${f(a.visibleMs.p95)} | ${f(lb.visibleMs.p95)} / ${f(la.visibleMs.p95)} |`;
  })
  .join('\n');
const resource = [before, after, largeBefore, largeAfter, loadBefore, loadAfter]
  .map((r) => `| ${r.label} | ${f(r.rssBytes / 1048576)} | ${f(r.eventLoopP95Ms)} |`)
  .join('\n');
const queueRows = [1, 5, 10]
  .map((chats) => {
    const b = queue.results.find((r) => r.chats === chats && r.mode === 'serial_reference');
    const a = queue.results.find((r) => r.chats === chats && r.mode === 'bounded_per_chat');
    return `| ${chats} | ${b.n} | ${f(b.p50)} / ${f(a.p50)} | ${f(b.p95)} / ${f(a.p95)} |`;
  })
  .join('\n');
const load5Rows = load5.results
  .map(
    (r) =>
      `| ${r.action} | ${r.n} | ${f(r.visibleMs.p50)} | ${f(r.visibleMs.p95)} | ${f(r.visibleMs.p99)} | ${f(r.errorRate * 100)} |`,
  )
  .join('\n');
await writeFile(
  'docs/performance/TELEGRAM_BOT_BENCHMARK.md',
  `# Telegram Bot benchmark

Date: 2026-11-10. **Production P95 <2 seconds is NOT VERIFIED.** All reported
numbers are measured locally with a synthetic Telegram transport and TEST payment
provider. No production payments, supplier orders or Telegram messages were sent.
Baseline commit: ${before.revision}. After: workspace changes on that commit.

## Method

Windows, Node ${after.node}, isolated native PostgreSQL 18 test instance bound to
loopback port 55439. The existing Docker PostgreSQL endpoint accepted TCP but
timed out at protocol handshake, so a separate temporary cluster was used. The
runtime still uses its original Supabase configuration; test overrides are only
process environment variables. PostgreSQL binaries came from
@embedded-postgres/windows-x64 18.6.0-beta.19, installed outside the repo.
The test database contains 111 categories, 527 published/approved products and
10,000 extra audit records. Larger run: 5,000 products. This is synthetic fixture
data, not a verified production snapshot or VPS performance claim.

The harness runs real grammY handleUpdate, middleware, CustomerRepository,
drafts, PaymentEngine, SQL transactions, QR PNG encoding and presenters. A
grammY transport transformer replaces all external Telegram methods with a
100ms timer. TEST payOS uses the existing SyntheticQrProvider; LIVE Supplier
preflight/payOS network are not exercised. No API HTTP call exists in ordinary
Bot browsing, so API time is N/A. DB timing includes network to local PostgreSQL.
Timers on this Windows host can overshoot (even zero-delay timers cost time).

For each flow: one first-use sample retained separately, then 100 samples.
First-use is **not** a cold PostgreSQL/DNS sample: setup has already warmed the
pool and catalog. Long-idle reconnect, real DNS/TLS cold start, Telegram ingress
and client painting are NOT RUN. Before/after use the same data, flow order,
transport delay and percentile calculation (nearest rank). The fixture keeps
catalog freshness at 86400 seconds to avoid expiring midway through the test;
production freshness configuration is unchanged.

Checkout creates real TEST rows with distinct draft/revision keys; it is not
just a snapshot query or a reused payment response. QR is sent as a real encoded
PNG to the stub. Assertions require one final content response and a photo for
checkout/QR. A general cart/search does not exist; quantity/quantity_change are
the implemented shopping-draft equivalents. There are no placeholder messages.

## Content latency, milliseconds (before / after)

This proxy is dispatch to **last successful content transport completion**,
separate from ACK. It excludes pre-dispatch polling queue delay in this harness.

| Interaction | n before/after | P50 | P95 | P99 | Error % |
| --- | --- | --- | --- | --- | --- |
${latency}

Every local proxy P95 is below 2000ms; this is not acceptance of the production
SLA. Error rate means handler error or missing content in this successful fixture.
Transport failures/rate limits are covered by regression tests, not injected in
this latency run. Runtime verification must include those errors and fallbacks.

## Breakdown (before / after)

| Interaction | Queries P50 | DB query ms P50 | Pool acquire ms P95 | Sum Telegram calls ms P95 | ACK ms P95 |
| --- | --- | --- | --- | --- | --- |
${breakdown}

Query counts include claims, draft writes and transactions; these did not need
to drop for transferred rows and serialization to improve. After changes,
categories transfer <=111 aggregate rows, list pages <=6 product rows and warm
detail one row. Evidence JSON adds catalogRows/catalogBytes where measured;
these counters cover catalog pool.query calls, not transaction client queries.
Cold old tokens still need an IDs-only lookup. Checkout rechecks authoritative
data under its original transaction locks.

Telegram call sums can exceed wall latency after overlapping ACK; do not add
parallel span totals. Supplier/payOS network time is N/A in TEST, not zero in
LIVE. JSON contains total-server and detailed per-flow quantiles.

## Scale and concurrent load

Larger run: n=30/flow, 5000 products, Telegram timer=0ms (still timer overhead).
P99 of 30 samples is only the observed maximum and is not a reliable tail
estimate; consult the 100-sample primary/load runs for P99. Concurrent load uses
10 independent owners and direct handleUpdate calls, not real Telegram flooding.
This stresses the 8-connection test pool, not the production four-chat dispatcher.
The c10 first batch includes cold profile initialization for each owner, while
only one first sample is removed; its nine remaining cold samples are retained.
Some exploratory baseline runs overlapped local test/build processes; in
particular the baseline c10 /start has large cold pool acquisition outliers.
Do not attribute all c10 /start improvement to code. These are smoke measurements,
not a controlled production capacity or CPU benchmark.

| Flow | 5000 products P50 before/after | 5000 products P95 before/after | c10 P95 before/after |
| --- | --- | --- | --- |
${scale}

Additional current-version c5 integration load (same real handlers/DB, 100ms
Telegram stub). No c5 baseline was recorded, so this is capacity evidence only:

| Flow | n | P50 | P95 | P99 | Error % |
| --- | --- | --- | --- | --- | --- |
${load5Rows}

Separate dispatcher microbenchmark: 30 batches, synthetic 50ms handler, no DB or
network. It compares the baseline serial algorithm to the actual bounded
dispatcher; all latencies start at receipt of the whole batch. It includes loads
of 1, 5 and 10 chats. This isolates the eliminated local queue wait.

| Chats | n interactions per mode | P50 before/after | P95 before/after |
| --- | --- | --- | --- |
${queueRows}

| Run | Process RSS MiB at end | Event-loop P95 ms |
| --- | --- | --- |
${resource}

RSS snapshots are not peak RAM or container CPU measurements. No local evidence
of increased memory/event-loop pressure was observed; production docker stats,
DB occupancy, Worker/Admin contention and quotas remain unverified. EXPLAIN
ANALYZE/BUFFERS JSON is saved in after*-plans.json for isolated fixture queries.
No heavy query was run on production; no new index was justified.

## Reproduce safely

Use a dedicated local PostgreSQL database. TEST_DATABASE_URL is validated as
loopback (or explicitly allowed local container hostname); remote targets are
rejected. The harness creates a random schema, applies migrations, and removes
only that schema on normal exit. Do not point it at production. On interruption,
an orphan test schema may remain in the dedicated test database.

\`\`\`powershell
$env:TEST_DATABASE_URL='postgresql://TEST_USER:TEST_PASSWORD@127.0.0.1:TEST_PORT/TEST_DB'
$env:ENV_FILE='NUL'
pnpm --filter @sumistore/bot... build
node tests/performance/telegram-benchmark.mjs --label=after --samples=100 --telegram-ms=100
node tests/performance/telegram-benchmark.mjs --label=after-large --samples=30 --products=5000 --telegram-ms=0
node tests/performance/telegram-benchmark.mjs --label=after-c10 --samples=100 --concurrency=10 --telegram-ms=100
node tests/performance/telegram-benchmark.mjs --label=after-c5 --samples=100 --concurrency=5 --telegram-ms=100
node tests/performance/telegram-queue-benchmark.mjs
node tests/performance/telegram-report.mjs
\`\`\`

For a fresh baseline, use a separate clean checkout of the baseline commit,
build it, copy the benchmark harness there, and run --label=before. Do not revert
the user's dirty worktree. On Linux use ENV_FILE=/dev/null and exported variables.
Run the same isolated commands on the VPS only against a dedicated local test
database, outside production resource-critical periods. For actual runtime
samples use telegram-traces.mjs on captured logs, as documented in the VPS guide.

## Validation and limits

- PASS: pnpm test, 374 tests including 66 Bot tests, real PostgreSQL integration,
  payment/idempotency/ownership/signature/fulfillment suites. Contracts/shared
  packages have no tests under their existing scripts.
- PASS: pnpm build (including Next.js Admin), pnpm typecheck, pnpm lint.
- PASS: focused customer policy/pagination and Bot ACK/queue tests after final
  query ordering changes; bounded fingerprint/privacy instrumentation tests.
- PASS: local benchmark flows report zero fixture errors; 527/5000 products,
  direct concurrent c10 load and scheduler loads 1/5/10.
- NOT RUN: production image/source verification, Supabase query plans/RTT, live
  Telegram/Supplier/payOS, real clicks/client painting, long-idle/cold-network
  measurements, production CPU/RAM and cross-service contention.

The first full-suite attempt exposed a missing durationMs on new telemetry
events (an existing regression test expects that field); this was fixed without
removing or disabling the assertion. The final full suite passed. Runtime
business behavior is preserved; the duplicate SQL eligibility policy is the
main future maintenance risk and has differential boundary tests.

Raw local evidence is under docs/performance/evidence/telegram-*.json. See
TELEGRAM_BOT_LATENCY_AUDIT.md for remaining bottlenecks and
TELEGRAM_BOT_VPS_VERIFY_AND_ROLLBACK.md for non-destructive production checks.
`,
);
