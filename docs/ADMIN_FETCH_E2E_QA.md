# Admin fetch and E2E QA

Audit date: 2026-11-04.

| Check | Result | Evidence |
|---|---|---|
| Debounce helper and cancellation | PASS | `pnpm --filter @sumistore/admin test`; timer-burst and cancellation tests in `apps/admin/__tests__/search-debounce.test.ts`. |
| Admin regression suite | PASS | 27 tests pass after adding search/session coverage. |
| Workspace typecheck | PASS | `pnpm typecheck`. |
| Admin production build | PASS | `pnpm --filter @sumistore/admin build`. |
| Workspace tests | PASS | `pnpm test`. |
| Diff whitespace | PASS | `git diff --check`. |
| Authenticated browser navigation | BLOCKED/NOT_RUN | No authenticated browser session or operator-approved credentials were available. No token or credential was logged. |
| Product typing with real catalog | BLOCKED/NOT_RUN | Browser network trace unavailable; source keeps API/DB data and does not add local rows or fake responses. |
| Live payOS, supplier purchase, fulfillment, Telegram | BLOCKED/NOT_RUN | Intentionally not attempted. |

The source-level request lifecycle now has a 350 ms debounce, aborts superseded requests, preserves loaded rows during revalidation, and prevents auth redirect fan-out during session bootstrap. Browser request counts and HTTP request IDs still require a real local browser run to mark PASS.
