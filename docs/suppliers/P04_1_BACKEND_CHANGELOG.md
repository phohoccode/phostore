# P04.1 Backend Changelog

## Changes

- Added the shared `PurchaseInputs` and `PurchaseRequirements` contract and a
  strict server parser for `customerEmail`, `slotMonths`, and
  `customerAccounts`.
- Extended website quote and checkout DTOs through the existing Next BFF, Fastify, payment
  engine, and worker payload construction while keeping SumiStore checkout
  compatible when no inputs are supplied.
- Added metadata-driven validation, canonical normalization, HMAC input
  fingerprints, signed quote binding, and conflict detection.
- Added encrypted v2 supplier terms to the atomic order/payment transaction;
  the worker decrypts and revalidates the immutable snapshot before mapping the
  CanBoSo request.
- Added native CanBoSo offer/product and stock-reservation bindings plus the
  trigger guard in `supabase/migrations/0051_canboso_checkout_inputs.sql`.
- Added the isolated PostgreSQL/Fastify/payOS/worker E2E fixture at
  `apps/api/src/canboso-checkout-e2e.test.ts`.
- Added server validation and HMAC tests in `packages/payments/src/purchase-inputs.test.ts`,
  Business Slot field mapping in `packages/sumistore/src/canboso/canboso.purchase.test.ts`,
  and authenticated BFF forwarding/CSRF coverage in
  `apps/admin/src/lib/checkout-bff-inputs.test.ts`.
- Removed one unused local from `packages/fulfillment/src/delivery.ts` so the
  existing fulfillment lint check passes without changing delivery behavior.

## Compatibility and rollback

Migration 0051 leaves legacy SumiStore rows and migration 0050 intact. Legacy
account snapshots remain readable. It adds nullable native-offer FKs, a source
exclusivity constraint, an immutable binding trigger, an encrypted-envelope
guard, a stock-hold index, and the catalog projection view.

Rollback procedure (operator only): stop new CanBoSo checkout using the existing
feature flag and purchase control, stop CanBoSo purchase dispatch, and preserve
encrypted orders, intents, keys, and delivery artifacts. Reconcile the existing
backlog before reverting application code; the old worker cannot process v2
slot/upgrade snapshots. Keep migration 0051 applied during application rollback.
Do not delete immutable bindings or keys, undo checks, or rewrite paid orders.
A later schema downgrade requires a separately reviewed migration after all
native orders/stock holds are resolved. No remote migration was run here.

Live purchase remains guarded by the existing runtime controls and by the
unverified-variant checks.
