# Risks and handoff

## Operational gates

- Keep using one canonical `DATABASE_URL`; do not add `LOCAL_DATABASE_URL` or an implicit fallback.
- Verify migration/schema readiness before diagnosing SQLSTATE `42703` or `42883`; the API must report unavailable data rather than return an empty successful response.
- Run API integration tests only through the isolated local PostgreSQL harness. Never point fixture tests at Supabase or another shared database.
- Keep payment, supplier and Telegram integrations disabled for local QA unless a separately approved transport double is in use.

## Follow-up

- Capture an approved staging trace for `/admin/overview` if a production latency decision is needed. Compare p50/p95, pool wait and the two query timings before considering query/index changes.
- If another batch changes shared packages, rerun downstream API, worker and bot typechecks before merging.
- Any future contract change must add a fail-before regression test, update the route matrix, and document the consumer impact.
