# P16 remaining issues

- Full live browser QA is intentionally not run: it would require real admin credentials and could touch production payment/supplier/Telegram paths. The isolated browser run is the evidence boundary.
- Existing source still contains some long operational explanations in deep drawers and customer-facing pages. They were retained where they explain payment, privacy, delivery or recovery risk; a follow-up can split them into disclosure/details without changing behavior.
- `apps/admin/src/app/api/admin/[...path]/route.ts` contains technical comments and request IDs by design. They are not shown in ordinary UI and were not changed.
- Existing browser harness records expected HTTP error console events during fault injection. These are QA evidence, not application regressions.
