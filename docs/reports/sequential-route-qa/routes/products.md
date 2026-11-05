# Products

Status: IN_PROGRESS. Real runtime read-only catalog and isolated full-stack writes are being verified sequentially.

## Reproduced issues and mini-plan

Browser PATCH returned 200 (`0fed8cf4-385c-479f-9fb5-e81192645cf6`), while the row retained its old title. The handler discarded the returned DTO/version and reconstructed partial state. A second save therefore carried a stale version. Drawer also treated a parent-caught API rejection as success, and reload-after-conflict did not update the selected product.

Fix plan: one DTO mapper for reads/writes, mutation locks, actual publish flag separate from effective availability, propagate rejected saves, refresh selected product/version explicitly. Target files: products page, ProductPriceDrawer, product-view. Preserve existing layout. Rollback the mapper/handlers together; no DB migration.

Implemented the plan, plus null-safe supplier cost/margin preview, safe integer/title validation, metadata failure notices and cancellable bounded sync polling. Unknown sync completion is shown as unknown/stale rather than asserted failure. Supplier API failures retain concise actionable copy.

## Evidence

- Real runtime catalog/search: successful; burst search causes one list GET, clearing causes one GET; no full-page skeleton on query changes.
- All six filter changes and five sort options: successful, eleven list GETs.
- Initial category loop interrupted by a Next configuration restart while introducing the isolated build directory; rerun required.
- `node --import tsx tests/browser/products-isolated.mjs`: four action groups passed after fix, including two successive saves, reload, publish/unpublish with SQL read-back. Writes use real Next/BFF/API/Postgres in a disposable schema and actual Supabase authentication. TEST_ONLY means generated isolated records, not intercepted transport. No public product edits or supplier purchase occurs. Console: zero errors.
- Expanded conflict/validation tests and real supplier sync are pending final results.

Artifacts are ignored at `.qa-artifacts/sequential-route-qa/products/` and `products-isolated-db/`. The isolated stack runs on 3100/3101 with its own Next build directory; existing membership subjects/roles are copied to the temporary schema, no fake users or auth bypass. Child processes and schema are removed in cleanup.
