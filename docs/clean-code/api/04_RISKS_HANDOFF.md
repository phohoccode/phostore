# Risks and handoff

## Operational gates

- Keep one canonical `DATABASE_URL`; do not add a local fallback or silently repair schema drift.
- SQLSTATE `42703`, `42883` or `23505` must remain observable in internal diagnostics and be verified against migration/readiness state before any operational fix.
- Keep provider integrations disabled in local QA unless an intercepted transport is explicitly used.
- Readiness timeout bounds the HTTP result; a custom check implementation must also cancel or contain any long-running underlying operation.

## Remaining verification

- Run the full isolated workspace suite after this batch and record its final pass/fail counts.
- For a production performance decision, capture approved read-only traces for overview, order-resolution, fulfillment detail/health and catalog wallet/health. Compare p50/p95, pool wait, query timings, query plans and payload sizes.
- If a future change touches shared packages again, rerun API, Worker and Bot downstream typechecks and contract tests.
- Any public contract change requires a fail-before regression test, consumer impact review and an updated route matrix.
