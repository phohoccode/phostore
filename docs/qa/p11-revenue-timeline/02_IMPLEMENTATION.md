# Implementation

- `apps/api/src/revenue-timeline.ts`: one bounded PostgreSQL query with `generate_series`, ICT bucketing, LIVE PAID filters, amount equality and safe integer conversion.
- `apps/api/src/admin-read-model.ts` and `apps/api/src/admin-read-routes.ts`: repository and authenticated route.
- `packages/contracts/src/admin.ts`: typed timeline DTO.
- `packages/admin-server/src/index.ts`, the Next BFF route, and `apps/admin/src/lib/admin-data-provider.ts`: server/client wiring.
- `apps/admin/src/lib/revenue-timeline-view.ts`: runtime DTO validation and typed chart adapter.
- `apps/admin/src/components/RevenueTimeline.tsx` and `page.tsx`: small range selector, error/retry state and existing chart render.
- `RevenueChart.tsx`: tooltip wording clarifies estimated gross profit and paid order count; colors, gradients, animation and responsive layout remain unchanged.
- Tests: `apps/api/src/revenue-timeline.test.ts`, `apps/admin/__tests__/revenue-timeline.test.ts`, and `tests/browser/revenue-timeline.mjs`. The browser script covers real authenticated range requests and desktop/mobile rendering without runtime mock responses.
