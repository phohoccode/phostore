# Telegram Bot order-link fix — 2026-11-15

## Symptom

Opening a paid order from the Telegram Bot link could return:

```json
{"error":{"code":"CUSTOMER_ORDER_NOT_FOUND"},"requestId":"..."}
```

In the isolated reproduction, the order and its Telegram grant existed. The failure occurred when the same browser also had a Customer Auth login for a different customer. The original production request ID was not traced against production logs or data.

## Confirmed root cause

The legacy route `GET /api/customer/orders/[publicCode]` first tried the Customer Auth/BFF path when an auth bearer was present. That path correctly enforced the authenticated customer's ownership and returned a deliberately non revealing 404 for an order owned by the Telegram customer. The route then did not recover the valid legacy Telegram grant. The download route had the same session/CSRF ambiguity.

The reproduced defect is an authorization-context collision. It does not require changing order, payment, or fulfillment data.

## Fix

- Added `GET /api/customer/link-orders/[publicCode]` for Bot-link detail reads.
- Added `POST /api/customer/link-orders/[publicCode]/download` for Bot-link ZIP downloads.
- The new routes always use the redeemed Telegram link session and its order grant. They do not consult or fall back to Customer Auth identity.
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

Other pre-existing dashboard/UI changes in the working tree are outside this fix.

## Evidence

`apps/admin/src/lib/customer-link-orders.test.ts` creates an isolated PostgreSQL schema and verifies:

- redeem → detail → ZIP with an unrelated Customer Auth session in the same cookie jar;
- replay/lost redeem response recovery;
- valid owner grant and rejection of another order;
- wrong CSRF, cross-origin, request body, missing, revoked, and expired sessions;
- expired/revoked links and a fresh link for the same order;
- the old route's collision behavior (the reproducing 404/403).

Validation on 2026-11-15:

- `pnpm --filter @sumistore/admin typecheck` — PASS
- `pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test src/lib/customer-link-orders.test.ts src/lib/customer-auth.test.ts src/lib/customer-auth-context.test.ts src/lib/customer-auth-client.test.ts src/lib/customer-dashboard-client.test.ts` — 40/40 PASS
- `pnpm --filter @sumistore/customer test` — 14/14 PASS
- `pnpm --filter @sumistore/admin build` — PASS (compile, lint/type validation, static generation, both new dynamic routes included)
- `git diff --check` — PASS

## Deployment and verification

Rebuild and restart the Next.js admin service so the new route tree is deployed. Then generate a new Bot order link and open it in a browser that is already signed in as a different customer. The order detail must load, and a delivered ZIP must download. Verify an order belonging to another Telegram user still returns a generic 404. Do not reuse an old captured token for the verification.

This audit did not create a real payment, supplier purchase, or production order; no production database writes or deployment were performed. Production/browser verification remains a deployment step. Link expiry and revocation remain intentional access limits: after expiry, generate a new link from the Bot.

