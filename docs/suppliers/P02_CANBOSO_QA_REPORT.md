# P02 — QA report

| Command                                                                              | Result              | Evidence                                                                                                                                                               |
| ------------------------------------------------------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pnpm typecheck                                                                       | PASS                | Workspace TypeScript completed                                                                                                                                         |
| pnpm --filter @sumistore/sumistore test                                              | PASS                | 8 files, 73 tests; OpenAPI snapshot, exact-decimal GET, quota, redaction and mock-only purchase contract tests                                                         |
| pnpm --filter @sumistore/catalog exec tsx --test src/canboso-read.test.ts            | PASS                | 7 local PostgreSQL tests: atomic rollback, stale timeout retention, idempotent upsert, lease/cooldown, namespace isolation, wallet isolation and durable quota penalty |
| pnpm --filter @sumistore/database exec tsx --test src/canboso-read-migration.test.ts | PASS                | 2 local PostgreSQL tests: disabled namespace, immutable durable purchase identity and zero worker/fulfillment side effects                                             |
| pnpm --filter @sumistore/api exec tsx --test src/canboso-routes.test.ts              | PASS                | 2 Admin auth/origin/query validation tests                                                                                                                             |
| pnpm test                                                                            | PASS                | All workspace suites passed; API 93, Worker 55, Catalog 39, Database 36 and existing supplier/fulfillment/payment/admin/bot suites completed with zero failures.       |
| pnpm run build                                                                       | PASS                | All workspace builds including Next.js Admin build completed                                                                                                           |
| pnpm run lint                                                                        | FAIL (pre-existing) | 27 diagnostics in unrelated fulfillment/browser test files; no changed P02 file reported                                                                               |
| pnpm run format:check                                                                | FAIL (pre-existing) | Existing repository-wide formatting drift; changed files are included in the same baseline set                                                                         |
| focused ESLint on changed P02 files                                                  | PASS                | No diagnostics                                                                                                                                                         |
| git diff --check                                                                     | PASS                | No whitespace errors                                                                                                                                                   |
| live authenticated GET                                                               | SKIP                | No rotated key/operator consent; no live supplier payload written                                                                                                      |
| live purchase POST                                                                   | ZERO CALLS          | Client has no purchase transport; tests assert URL never contains /purchase                                                                                            |

## Safety evidence

- CanbosoReadClient has no generic POST method and exposes only products, balance and orders.
- CanbosoSupplierAdapter has no purchaseProvider; SupplierRegistry.purchaseProvider('canboso') returns unsupported.
- API routes are nested under existing /admin authentication and return supplier-scoped read DTOs.
- Catalog projection never enables an offer or creates a store product.
- GET failures never delete prior rows; stale/error state is explicit.
- Key is sent only to the documented query/header location and is absent from structured logs.
- Migration tests prove `(supplier_id, idempotency_key)` is durable and immutable, but this is a P03 reservation; no purchase provider or worker route is enabled.
