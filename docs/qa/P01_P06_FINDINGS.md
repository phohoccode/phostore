# P01–P06 findings

## F-001 — Authenticated customer BFF mutations bypassed CSRF (fixed, P0)

Reproduction: with a valid customer auth cookie, send `POST /api/checkout` or `POST /api/customer/orders/:code/download` without `x-csrf-token`. The BFF previously called `getCustomerBearerToken` and forwarded the request; the legacy one-time-link path did enforce CSRF. Root cause was two authentication paths with only the legacy path invoking `customer-orders.ts:csrf`.

Fix: `isCustomerSessionCsrfValid` in `apps/admin/src/lib/server/customer-auth.ts:419`, checks in `checkout-api.ts:21`/`:79` and `customer-dashboard-api.ts:52`, and client propagation in `checkout-client.ts:116`/`:138` plus checkout/cart components. Regression coverage is in `apps/admin/src/lib/customer-auth.test.ts` and the checkout client test.

## F-002 — Build emitted deprecated Next tracing option (fixed, P2)

`pnpm build` emitted `outputFileTracingIgnores has been moved`. The option was renamed to `experimental.outputFileTracingExcludes` in `apps/admin/next.config.mjs:29`; behavior and UI are unchanged.

## F-003 — Order polling Hook dependency warning (fixed, P2)

Next build reported a missing `order.payment` dependency in `apps/admin/src/app/account/orders/[id]/page.tsx`. The effect now derives `paymentStatus` and uses that scalar, preventing an object dependency/stale closure warning without changing polling cadence or markup.

## F-004 — Concurrent workspace typecheck/build race (remaining, P1)

Running `pnpm typecheck` concurrently with `pnpm build` reproduced `TS6053` for generated `.next/types/**/*.ts`; running admin typecheck after build passes. This is a tooling race caused by build cleanup/regeneration, not a runtime type error. Serialize CI checks or use isolated build directories before release.

## F-005 — Readiness callback cannot cancel arbitrary custom work (remaining, P2)

`apps/api/src/server.ts:boundedCheck` bounds the HTTP response with `Promise.race`, but `ApiOptions.checkDatabase` has no abort parameter. A custom callback that ignores the timeout can continue consuming resources after a 503. Default pool queries already have query/statement timeouts. A future contract should accept an optional `AbortSignal` and make custom checks honor it.

## F-006 — Browser evidence unavailable (blocked, P1)

Local `3000` and `3001` health endpoints responded, but the CUA browser access host reported unavailable. No claim is made for visual, slow-network, responsive, console, or tab-switch E2E behavior.

## F-007 — Full isolated suite had environment/isolation failures (P1)

`pnpm test` completed many package suites but API reported 18 failures (`P05_FIXTURE_PRODUCTION_FORBIDDEN` / `ISOLATED_TEST_REQUIRED`) while test workers mutate runtime environment. This needs a serialized or per-worker environment fix before release confidence; it is recorded as FAIL rather than ignored.

## F-008 — Customer BFF re-read the same session (fixed, P2)

Checkout quote/create and authenticated ZIP download first loaded the customer session for CSRF validation, then loaded and decrypted the same session again to obtain the bearer. The shared `readCustomerSession` path now returns the validated session and bearer together, so each of those BFF requests performs one session read and one identity/provider projection.

## F-009 — Admin BFF policy and read dispatch were concentrated in one route file (fixed, P2)

The catch-all route mixed path/origin/body policy with a large GET dispatch chain. Shared policy now lives in `admin-bff-policy.ts`, and the authenticated GET dispatch lives in `admin-bff-read-handler.ts`; the public route contract and error mapping are unchanged. Regression coverage includes traversal, browser bearer rejection, body limits, origin checks and badge route behavior.

