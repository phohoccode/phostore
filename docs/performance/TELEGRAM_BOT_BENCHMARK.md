# Telegram Bot benchmark

## Method

`tests/performance/telegram-benchmark.mjs` creates a random schema in a validated local PostgreSQL target, applies real migrations, inserts 527 products/111 categories and approval-audit noise, then drives the real grammY handlers with a test-only Telegram transport and TEST QR provider. It records server dispatch-to-last-content-transport completion, separate callback ACK timing, DB query/acquire telemetry, rows/bytes, error rate, heap and event-loop delay. No real Telegram request, Supplier request, payOS request, order or payment is created.

The authoritative post-change run is `evidence/telegram-after-sql-read-100.json` (`n=100` per flow). The pre-change comparison is `evidence/telegram-after-audit.json` (`n=30`, captured before the SQL read-path change). The 30-sample run with explicit DB/transport sensitivity is `evidence/after-sql-route-rtt10.json`.

Environment: Windows, Node 22.13.1, pnpm 10.34.5, Docker PostgreSQL 16, warm sequential samples, 25 ms synthetic Telegram transport delay, TEST payment provider. `p95` is nearest-rank. A 100-sample `p99` is useful for this local comparison but is not a production tail estimate.

## Reproduce

```powershell
pnpm run build
$env:TEST_DATABASE_URL='postgresql://TEST_USER:TEST_PASSWORD@127.0.0.1:TEST_PORT/TEST_DB'
$env:ENV_FILE='NUL'
node tests/performance/telegram-benchmark.mjs --label=after-sql-read-100 --samples=100 --telegram-ms=25
node tests/performance/telegram-benchmark.mjs --label=after-sql-read-rtt10 --samples=30 --telegram-ms=25
node tests/performance/benchmark.mjs --label=after-sql-route --samples=30 --rtt=10 --telegram-ms=25 --bot=true
node tests/performance/telegram-queue-benchmark.mjs
```

The database target must be loopback/local; the harness creates and drops only its random schema. Do not set these commands to production. A fresh before run must be performed from a clean baseline checkout with the same fixture and command; the retained pre-change capture is available for comparison.

## Result summary

All 100-sample post-change local content P95 values were below 2,000 ms: `/start` 31.95 ms, menu 63.43 ms, categories 78.72 ms, list 78.71 ms, pagination 78.31 ms, detail 78.62 ms, quantity 78.45 ms, quantity change 73.99 ms, checkout 117.46 ms and QR 93.87 ms. Callback ACK P95 was approximately 31.7 ms in the same synthetic transport. Error rate was 0% in the fixture.

These are server-side proxy measurements. They exclude Telegram ingress, real Telegram API throttling/network, client painting, live Supabase RTT/pool saturation, Supplier and payOS latency. They do not establish the production acceptance target. A VPS run must use a test bot/account or a controlled trace sample and must not create live payments.
