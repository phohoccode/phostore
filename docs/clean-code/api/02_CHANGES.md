# API changes

## Implemented

`AdminReadRepository.overview` now starts its KPI aggregation and supplier wallet snapshot reads together with `Promise.all`. The reads are independent, so this reduces request wall time to the slower query while preserving the existing two-query behavior, DTO mapping, freshness rules and public response shape.

Added `apps/api/src/admin-read-performance.test.ts`. The test uses a barrier-backed pool double: it only completes when both SQL reads have started. A sequential implementation would time out, so the test protects the concurrency property without using production data or external providers.

## Deliberately unchanged

- No endpoint, HTTP method, status code, pagination field, error code, payment state, refund state or database schema changed.
- No production payOS, supplier or Telegram request is made by the test.
- No migration, index or fallback database path was added.
