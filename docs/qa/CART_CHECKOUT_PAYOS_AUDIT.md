# Cart → Checkout → payOS audit

## Root cause

The disappearing line was caused by `CartContext.isolateItemForCheckout()` in `apps/admin/src/lib/cart-context.tsx`. Both the cart's single-item checkout action and the product page's “Mua ngay” action called it before routing to `/checkout`. The function selected the target line, replaced the full cart with `[target]`, and persisted that reduced array to `localStorage`. Browser back therefore showed a cart that had already lost every other line, even though no order, QR code, or payment existed.

No backend cart mutation is involved: the cart is client persisted under `phostore_cart_v1`. The CUA browser access host was unavailable, but a headless Playwright smoke check against the local admin server captured the pre-QR flow: clicking the single-item checkout action made no `/api/checkout` request, and navigating back preserved both cart lines and quantities in `phostore_cart_v1`.

## Implemented contract

- Checkout selection now creates an immutable `CHECKOUT_DRAFT` in tab-scoped `sessionStorage` (`phostore_checkout_draft_v1`) and never writes a filtered cart.
- The draft stores the product identity, requested quantity, displayed snapshot and payment token once the backend creates the payment. Quote/create requests still send only product ID and quantity; server pricing, stock and idempotency remain authoritative.
- Back, forward, reload, closing the QR page, cancellation, expiration and failed payment leave `phostore_cart_v1` unchanged.
- The payment response now includes the authoritative `productId`. Only a server-reported `PAID` status calls `reconcilePaidCheckout(token, productId, quantity)`.
- Reconciliation subtracts only the paid quantity from the matching current line, preserving quantities added while payment was pending and preserving all other lines. A bounded local token ledger prevents polling/refresh repeats from decrementing again.

## Files changed

- `apps/admin/src/lib/cart-context.tsx`: checkout draft persistence, paid reconciliation, and pure quantity reconciliation helper.
- `apps/admin/src/components/checkout/cart-view.tsx`, `checkout-view.tsx`, `product-purchase-actions.tsx`: select a draft instead of filtering the cart.
- `apps/admin/src/components/checkout/checkout-payment-view.tsx`: reconcile only on verified `PAID`.
- `packages/contracts/src/payment.ts`, `packages/payments/src/index.ts`: expose the order's authoritative `store_product_id` as `PaymentView.productId`.
- `apps/admin/src/lib/cart-context.test.ts`: regression tests for exact quantity, unrelated lines, canonical IDs and non-negative results.
- `apps/api/src/quantity-checkout.test.ts`: verifies the payment response carries the product identity used for reconciliation.
- `apps/bot/src/*payment*.test.ts`, `apps/bot/src/bot-ui.test.ts`, `apps/bot/src/shopping-ux.test.ts`, `apps/bot/src/ui-catalogue.test.ts`: add the required product identity to typed payment fixtures.
- `tests/browser/cart-checkout-preservation-isolated.mjs`: isolated browser contract coverage for the cart/payment state transitions.

The cart logic changes make no intentional layout, typography, color or navigation redesign; they only select the draft, expose pending-order recovery, and pass the authoritative payment identity to reconciliation. Separate UI edits present in the worktree were preserved and are outside this audit's visual certification.

## Validation

- `pnpm --filter @sumistore/contracts build` — PASS
- `pnpm --filter @sumistore/admin typecheck` — PASS
- `pnpm --filter @sumistore/payments typecheck` — PASS
- `pnpm --filter @sumistore/api typecheck` — PASS
- `pnpm --filter @sumistore/admin lint` — PASS
- `pnpm --filter @sumistore/admin test` — PASS (98 tests)
- `pnpm --filter @sumistore/bot typecheck` — PASS
- `pnpm --filter @sumistore/bot test` — PASS (74 tests)
- `pnpm --filter @sumistore/payments test` — PASS (60 tests)
- `pnpm --filter @sumistore/api exec tsx --test src/quantity-checkout.test.ts` — PASS (2 tests)
- `pnpm --filter @sumistore/api exec tsx --test src/website-checkout-auth.test.ts` — PASS (1 test)
- `pnpm --filter @sumistore/admin build` — PASS (37 routes)
- `pnpm typecheck` — PASS (all workspace projects)
- `pnpm lint` — PASS
- Headless Playwright pre-QR flow — PASS: checkout click/back preserved 2 lines and quantities; no checkout API request occurred before QR creation.
- `pnpm exec tsx tests/browser/cart-checkout-preservation-isolated.mjs` — PASS: isolated fixture covered pre-QR back, QR/back, exact paid reconciliation after adding quantity, paid refresh idempotency, expired/canceled/failed preservation, transient status timeout retry, double-click checkout, concurrent tabs, and exactly one checkout-create POST. The fixture used a disposable database schema and intercepted checkout responses; no live payOS request was made.

Server/API coverage also validates authentication ownership, stock/price drift, signed duplicate webhooks, and idempotent provider capture. The live-mode local server was not used to create a real QR or payment.

The repository contains an untracked `scripts/test-cart-checkout-flow.mjs` draft that would create a QR through the currently live-configured local server; it was deliberately not executed. The browser contract test above is the safe post-QR evidence; the draft should only be used after it is adapted to an isolated TEST provider.
