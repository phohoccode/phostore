# Telegram Bot order-link fix — 2026-11-15

## Symptom

Opening a paid order from the Telegram Bot link could return:

```json
{ "error": { "code": "CUSTOMER_ORDER_NOT_FOUND" }, "requestId": "..." }
```

In the isolated reproduction, the order and its Telegram grant existed. The failure occurred when the same browser also had a Customer Auth login for a different customer. The original production request ID was not traced against production logs or data.

## Confirmed root cause

The legacy route `GET /api/customer/orders/[publicCode]` first tried the Customer Auth/BFF path when an auth bearer was present. That path correctly enforced the authenticated customer's ownership and returned a deliberately non revealing 404 for an order owned by the Telegram customer. The route then did not recover the valid legacy Telegram grant. The download route had the same session/CSRF ambiguity.

The reproduced defect is an authorization-context collision. It does not require changing order, payment, or fulfillment data.

## Fix

- Added `GET /api/customer/link-orders/[publicCode]` for Bot-link detail reads.
- Added `POST /api/customer/link-orders/[publicCode]/download` for Bot-link ZIP downloads.
- The new routes always use the redeemed Telegram link session and its order grant. They do not consult or fall back to Customer Auth identity.
- The generic legacy detail/download routes remain backward-compatible for already-open tabs: when a syntactically valid Telegram-link session is present, a Customer Auth 404 cannot hide a valid grant. The shared `CustomerOrderAccess` query still performs the final customer, owner, session, grant, and order checks.
- Existing ownership, session expiry/revocation, grant, fulfillment, entitlement, CSRF, origin, and no-body checks remain enforced in the shared server code.
- Updated `/customer/orders/[publicCode]` and `DeliveryZipCard` to call the link-specific endpoints. The authenticated dashboard routes under `/account` remain on the canonical Customer Auth endpoints.

No database migration or production data change was required.

Changed implementation files:

- `apps/admin/src/app/api/customer/link-orders/[publicCode]/route.ts`
- `apps/admin/src/app/api/customer/link-orders/[publicCode]/download/route.ts`
- `apps/admin/src/app/customer/orders/[publicCode]/page.tsx`
- `apps/admin/src/components/customer/DeliveryZipCard.tsx`
- `apps/admin/src/lib/customer/client.ts`
- `apps/admin/src/lib/server/customer-orders.ts`
- `apps/admin/src/app/api/customer/orders/[publicCode]/route.ts`
- `apps/admin/src/app/api/customer/orders/[publicCode]/download/route.ts`
- `apps/admin/src/lib/customer-link-orders.test.ts`
- `tests/p10-browser.mjs`
- `docs/P10_CUSTOMER_ORDER_WEB_CONTRACT.md`

Other pre-existing dashboard/UI changes in the working tree are outside this fix.

## Evidence

`apps/admin/src/lib/customer-link-orders.test.ts` creates an isolated PostgreSQL schema and verifies:

- redeem → detail → ZIP with an unrelated Customer Auth session in the same cookie jar;
- replay/lost redeem response recovery;
- valid owner grant and rejection of another order;
- wrong CSRF, cross-origin, request body, missing, revoked, and expired sessions;
- expired/revoked links and a fresh link for the same order;
- the old route's collision regression and compatibility fallback;
- forged/missing link-session cookies remain denied.

Validation on 2026-11-15:

- `pnpm --filter @sumistore/admin typecheck` — PASS
- `pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test src/lib/customer-link-orders.test.ts src/lib/customer-auth.test.ts src/lib/customer-auth-context.test.ts src/lib/customer-auth-client.test.ts src/lib/customer-dashboard-client.test.ts` — 40/40 PASS
- `pnpm --filter @sumistore/customer test` — 14/14 PASS
- `pnpm --filter @sumistore/admin build` — PASS (compile, lint/type validation, static generation, both new dynamic routes included)
- `pnpm --filter @sumistore/admin lint` — PASS
- `node tests/p10-browser.mjs` — PASS with a real encrypted unrelated Customer Auth session, isolated PostgreSQL, actual Next page/BFF and Fastify ownership query. Browser coverage includes link redemption, reload, ZIP bytes, generic-route compatibility, mobile/desktop, schema outage/recovery, expired token, missing cookie, and no customer request loop for 45 seconds idle. Provider and Telegram transports are intercepted; no real transaction was sent. Redacted evidence: `.qa-artifacts/p10-link-fix/browser-evidence.json`.
- Prettier checks for the changed code and browser harness — PASS
- `git diff --check` — PASS

Final regression rerun: the combined Customer Auth/link suite plus the image
BFF/client suite passed 42/42; Customer repository passed 15/15 and Bot renderer
passed 6/6. Admin lint, typecheck, and production build passed again. The image
feature has its separate handoff in `PRODUCT_WEBSITE_IMAGE_QA.md`; it adds no
Bot/payment/order/fulfillment mutation behavior.

## Deployment and verification

Rebuild and restart the Next.js admin service so the new route tree is deployed. Then generate a new Bot order link and open it in a browser that is already signed in as a different customer. The order detail must load, and a delivered ZIP must download. Verify an order belonging to another Telegram user still returns a generic 404. Do not reuse an old captured token for the verification.

This audit did not create a real payment, supplier purchase, or production order; no production database writes or deployment were performed. Local browser verification passed; production verification remains a deployment step. The original request ID `d7b05885-d64b-47b3-ab1f-efe855c14e81` has not been correlated with production logs, so this report confirms the reproduced defect and its local fix rather than claiming production is already repaired. Link expiry and revocation remain intentional access limits: after expiry, generate a new link from the Bot.
