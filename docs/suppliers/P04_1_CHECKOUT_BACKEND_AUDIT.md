# P04.1 checkout backend audit

Audited before implementation on `main` at `ae38589`. The worktree already
contained uncommitted P04 UI and PWA work; these are retained. The requested
repository commit is authorized, while deployment, remote migration, live
payment, and live supplier purchase remain out of scope.

## Confirmed flow and defects

| UI field | Request boundary | Validation / storage before P04.1 | Worker / supplier field | State |
| --- | --- | --- | --- | --- |
| `customerEmail` | Product form -> cart/draft | CheckoutView omits it; strict Fastify schema rejects it | PurchaseInput supports it -> `customer_email`, but claim never populates it | BROKEN |
| `slotMonths` | Product form -> cart/draft | Quote has no variant dimension; no verified per-month price contract | `slot_months` exists in adapter | BROKEN / pricing UNVERIFIED |
| `customerAccounts` | Product form -> cart/draft | CheckoutView omits it; no order input encryption | `customer_accounts` exists; supplier intent encryption cannot recover missing order inputs | BROKEN |
| product / quantity / key / quote | CheckoutView -> Next BFF -> Fastify -> PaymentEngine | Existing strict validation, signed quote, transaction, stock holds and request-key fences | Verified receipt -> PURCHASE job -> supplier registry | WORKING for SumiStore |
| source identity | Database selection only | CustomerRepository/catalog inner-join legacy supplier_products; 0050 forbids native CanBoSo store binding | orders supplier binding is immutable | MISSING native checkout projection |

Evidence: `apps/admin/src/components/storefront/product-purchase-actions.tsx:36`,
`apps/admin/src/lib/cart-context.tsx:15`,
`apps/admin/src/components/checkout/checkout-view.tsx:175`,
`apps/admin/src/lib/checkout-client.ts:37`,
`apps/admin/src/lib/server/checkout-api.ts:68`,
`apps/api/src/server.ts:94`, `packages/payments/src/index.ts:408`,
`packages/customer/src/index.ts:388`,
`packages/fulfillment/src/index.ts:303`,
`packages/sumistore/src/canboso/canboso.purchase.ts:68`,
`supabase/migrations/0050_canboso_purchase_engine.sql:34`.

There is **no order_snapshots table/purchase_inputs column** in the current
flow. The actual immutable field is `orders.supplier_purchase_snapshot`.
0050 currently rejects every non-account input before payment and replaces the
snapshot with catalog terms. It must be superseded by an additive migration,
not edited or disabled.

## Existing safety boundaries retained

- P02.1/P03 evidence is documented OpenAPI, not live verification. Known source
  product types are account/slot/upgrade_account; Business is an external
  product ID, not a new source enum. No price-by-month contract is proven.
- payOS verified receipt/inbox and audit matching are required before purchase;
  a PAID string alone is insufficient.
- A purchase has a durable operation/key/fingerprint and fenced worker lease.
  Unknown/409/timeout stays RECONCILING. History contains no deliverable and
  cannot authorize an entitlement or ZIP.
- Source selection is independent of Website/Telegram delivery channel.
- Key rotation remains an operator blocker; no key is printed or changed.

## Implementation plan

Use one canonical strict camelCase input DTO; wire it through quote/checkout
and BFF; validate against locked native offer metadata; reject unsupported
month pricing before payment. Keep legacy SumiStore projections intact while
adding native offer bindings and stock holds behind the existing disabled
deployment control. Store a versioned AES-GCM input envelope and non-sensitive
terms atomically on orders, with keyed input identity for replay conflicts.
Worker decrypts/revalidates the immutable snapshot and reuses P03 intent,
adapter, encryption, reconciliation, and delivery state machine.

## Implemented evidence

- `apps/admin/src/components/checkout/checkout-view.tsx` sends the canonical
  `purchaseInputs` object to both `/checkout/quote` and `/checkout`; the Next
  BFF forwards the payload without dropping the field.
- `apps/api/src/server.ts` keeps strict Zod boundaries and maps only the
  allow-listed camelCase fields. `packages/payments/src/purchase-inputs.ts`
  performs shape validation and HMAC input identity;
  `packages/contracts/src/purchase-inputs.ts` applies supplier/product metadata
  rules.
- `packages/customer/src/index.ts` resolves native `supplier_offers` through
  the immutable `store_products.supplier_offer_id` binding. Migration 0051 adds
  the native binding, stock-hold binding, and trigger checks without editing
  migration 0050.
- `packages/payments/src/index.ts` verifies the signed quote against the
  canonical input fingerprint and inserts the encrypted v2 envelope in the
  same transaction as order/payment intent creation. The snapshot is passed to
  PostgreSQL as `JSON.stringify(...)` so JSONB receives a valid value.
- `packages/fulfillment/src/index.ts` decrypts and revalidates the immutable
  snapshot, derives the same keyed request fingerprint, and maps only the
  supplier fields required by the CanBoSo contract. Ambiguous supplier results
  remain `RECONCILING`; delivery is never created without a confirmed
  deliverable.

The full field path is:

`ProductPurchaseRequirements` → cart draft → Next BFF → strict Fastify DTO →
signed quote/payment engine → encrypted `orders.supplier_purchase_snapshot` →
verified PAID worker job → decrypted snapshot → CanBoSo adapter request.

| Field | UI/request | Server validation | DB / Worker | Adapter | Final state |
| --- | --- | --- | --- | --- | --- |
| Email | `checkout-view.tsx:94`, `:182` | `server.ts:114`, `:137`; shared validator | `payments/src/index.ts:677` envelope; `fulfillment/src/index.ts:132`, `:398` decrypt | `canboso.purchase.ts:68` → `customer_email` | WORKING (isolated E2E) |
| Accounts | same canonical DTO | count/uniqueness/length/type/quantity rules | same encrypted immutable envelope; keyed purchase identity at `fulfillment/src/index.ts:402` | `customer_accounts` | WORKING (isolated E2E) |
| Month | same canonical DTO | allowed-month validation; `payments/src/index.ts:978` rejects unverified pricing | no order/payment when pricing is unverified | `slot_months` verified with injected adapter fixture only | BLOCKED before payment by design |
| Native source | database only | `customer/src/index.ts:410` locks source and store | migration 0051 source and reservation FKs | source ID taken from order snapshot | WORKING (isolated PostgreSQL) |

Paths in this table are relative to their existing `apps/admin/src/components/checkout`,
`apps/api/src`, or `packages` directories, as applicable. The BFF source
`apps/admin/src/lib/server/checkout-api.ts:68` already forwards the complete
request text; the new authenticated BFF test proves field preservation and
CSRF/session rejection. Browser rendering was not exercised in this task.

The new trigger initially failed on JSONB operator precedence in its envelope
allow-list expression. Parenthesizing `(terms->'inputs')` before subtracting
the text-key array fixed the real PostgreSQL failure. No trigger was disabled.
The SumiStore probe preserves the existing two-query opaque-token path; the
legacy checkout error response shape is also retained.
