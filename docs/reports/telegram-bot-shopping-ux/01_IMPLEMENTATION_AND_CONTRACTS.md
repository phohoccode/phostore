# Implementation and Contracts

## Bot callbacks

- `qty:<product-token>` opens a persisted quantity draft.
- `q:<draft-token>:<revision>:<1-5>` selects a preset quantity.
- `q:<draft-token>:<revision>:custom` starts private text entry; `change` returns to presets and `pay` confirms.
- Existing catalog, order, support, terms and payment status callbacks remain unchanged.
- `/nap` and `/sodu` remain truthful aliases in the Telegram command menu; they explain that wallet top-up is unavailable rather than pretending to create a payment.

Callback payloads contain opaque product tokens and bounded integers only. They do not contain prices, secrets, supplier IDs or credentials.

## Checkout invariants

- Quantity is an integer in the configured server limit and is checked against current stock.
- `total_snapshot_vnd = sale_price_snapshot_vnd * quantity` uses integer arithmetic and safe-integer bounds.
- Existing advisory locking, idempotency keys, payment event inbox and immutable snapshot triggers remain the authority for order/payment state.
- Payment is not marked paid from a sent QR image; only verified provider events update paid state.
- When Stars/payment capability is unavailable, confirmation omits the dead `Thanh toán` button and explains the missing configuration.

## Files changed

- `apps/bot/src/bot.ts`
- `apps/bot/src/index.ts`
- `apps/bot/src/payments.ts`
- `apps/bot/src/presenters.ts`
- `packages/customer/src/index.ts`
- `packages/customer/src/shopping.ts`
- `packages/payments/src/index.ts`
- `apps/api/src/server.ts`
- `supabase/migrations/0015_bot_quantity_drafts.sql`
- `apps/bot/src/shopping-ux.test.ts`
