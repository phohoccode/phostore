# SumiStore Telegram Bot latency audit

Audit date: 2026-11-11. The checkout was audited locally at the Git HEAD shown by `git rev-parse HEAD`; no VPS, Supabase production, Telegram, Supplier or payOS credentials were used.

## Runtime call chain

```text
Telegram update
  -> grammY Bot.handleUpdate / polling consumer
  -> trace + privacy-safe update.received
  -> callback ACK (callback updates only)
  -> rate limit + telegram_updates claim + customer profile check
  -> command/callback handler
  -> CustomerRepository / PaymentEngine
  -> one DATABASE_URL PostgreSQL pool (TLS verification in production)
  -> policy-safe renderer
  -> Telegram edit/send/photo request
```

Ordinary catalog browsing reads the local catalog. It does not call Supplier or payOS. Checkout keeps the supplier preflight, transaction locks, snapshot validation, idempotency and payment state machine. The polling runtime holds one DB-backed consumer lock and runs payment maintenance single-flight beside update consumption.

## Evidence and findings

The largest measured Bot read-path issue was `CustomerRepository.categories/products/product` loading up to 10,001 joined projection rows and filtering visibility in Node. On the 527-product fixture, categories/list/detail transferred 527 rows per interaction. The change in `packages/customer/src/index.ts` now applies the existing sellability, approval, stock, freshness, availability, margin and cost-review policy in SQL; categories aggregate in PostgreSQL; lists use `LIMIT pageSize+1` plus a window count; detail resolves an opaque token from IDs and fetches one projection row. Checkout remains authoritative and locked.

The pre-change capture is `evidence/telegram-after-audit.json`; the post-change capture is `evidence/telegram-after-sql-read-100.json`. Both are warm, sequential local runs with the same 527-product/111-category fixture, 25 ms per Telegram transport call and 100 samples per interaction. `p99` is the observed nearest-rank tail for these samples; it is not a Telegram SLA.

| Interaction     |    Before P50/P95/P99 ms |     After P50/P95/P99 ms | Queries P95 | Catalog rows P95 before → after |  Errors |
| --------------- | -----------------------: | -----------------------: | ----------: | ------------------------------: | ------: |
| `/start`        |    31.02 / 31.77 / 45.94 |    31.01 / 31.95 / 32.08 |       2 → 2 |                           0 → 0 | 0% → 0% |
| Menu            |    62.03 / 63.47 / 77.43 |    62.29 / 63.43 / 63.67 |       2 → 2 |                           0 → 0 | 0% → 0% |
| Categories      |    77.45 / 78.67 / 79.02 |    77.57 / 78.72 / 78.93 |       3 → 3 |                       527 → 111 | 0% → 0% |
| Product list    |    77.68 / 78.44 / 78.49 |    77.44 / 78.71 / 78.79 |       3 → 3 |                         527 → 7 | 0% → 0% |
| Pagination      |    77.56 / 78.60 / 78.70 |    77.54 / 78.31 / 78.73 |       3 → 3 |                         527 → 7 | 0% → 0% |
| Detail          |    77.52 / 78.65 / 78.92 |    77.50 / 78.62 / 78.95 |       3 → 4 |                      527 → 528* | 0% → 0% |
| Quantity        |    77.64 / 78.53 / 93.12 |    77.58 / 78.45 / 78.83 |       4 → 5 |                      527 → 528* | 0% → 0% |
| Quantity change |    72.69 / 87.04 / 87.30 |    72.54 / 73.99 / 86.98 |       4 → 5 |                      527 → 528* | 0% → 0% |
| Checkout        | 103.56 / 118.27 / 118.85 | 103.70 / 117.46 / 130.73 |     33 → 34 |                      527 → 528* | 0% → 0% |
| Receive QR      |    77.49 / 93.77 / 93.97 |    92.33 / 93.87 / 94.04 |       7 → 7 |                           0 → 0 | 0% → 0% |

`*` includes the opaque-token candidate ID scan plus the final authoritative projection/checkout reads; it is measured transferred rows, not a claim that 528 rows are rendered. The read-path change materially reduces list/category transfer and avoids Node-side filtering. Local wall latency is already far below 2 seconds, so the local run does not prove a VPS P95 or client paint time.

Callback ACK is issued before repository and provider work. In the 100-sample post-change run its P95 was about 31.7 ms for normal callbacks under the synthetic 25 ms transport, while content completion stayed below 2 seconds. ACK is reported separately and is never treated as content completion.

## Remaining bottlenecks and limits

Telegram ingress/egress, polling queue delay, real Supabase Session Pooler RTT/occupancy, client rendering, Supplier and payOS network time, production CPU/RAM and cross-service contention were not observable in this environment. The opaque HMAC callback format still requires an ID candidate scan for detail/checkout; changing that format would be a protocol migration and was intentionally not attempted. Checkout has many correctness-preserving SQL/state checks and remains the slowest local flow. No production SLA is claimed.
