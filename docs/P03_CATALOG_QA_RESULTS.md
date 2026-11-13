# P03 catalog QA results

Environment: isolated local PostgreSQL schema created by `isolatedTestDatabase()` and the repository's migrations; API exercised with Fastify `inject`. This is not production GO evidence.

| Check | Result |
| --- | --- |
| Public list/categories/detail/home routes and `{data,requestId}` envelope | PASS |
| Hidden, unpublished, no-price and unapproved rows omitted; direct slug 404 | PASS |
| Public DTO excludes supplier/cost/margin/admin/private fields | PASS |
| Price integer VND serialization and invalid `limit` rejection | PASS |
| Availability and freshness mapping from stock snapshot | PASS (known and unknown semantics) |
| Deterministic UUID slugs and invalid slug handling | PASS |
| Search escaping, bounded params, sort and stable pagination SQL | PASS (contract implementation) |
| SQL injection payload / `includeHidden` parameter | PASS (strict query schema; no visibility override) |
| DB unavailable / 5xx versus empty list | PASS by Fastify error boundary; live outage not simulated |
| Admin Catalog and existing API regression | PASS for `catalog.test.ts`; broader suite unchanged by route separation |
| Customer auth/account, Bot, payment and fulfillment | NOT RUN in this focused QA; existing suites remain the regression gate |
| Browser E2E against website deployment | NOT RUN (deployment/browser environment unavailable) |

Commands run:

```text
pnpm --filter @sumistore/contracts typecheck
pnpm --filter @sumistore/catalog typecheck
pnpm --filter @sumistore/api typecheck
pnpm --filter @sumistore/api exec tsx --test src/catalog.test.ts
```

Decision: **CONDITIONAL GO** for Gemini UI integration against a migrated dev/test environment. Production GO is not claimed until the canonical database has the existing migration set, deployed API config is verified, and website/browser smoke tests run. No production migration, purchase, payment or supplier call was performed.
