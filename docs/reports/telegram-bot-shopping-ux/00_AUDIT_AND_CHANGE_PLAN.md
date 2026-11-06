# Audit and Change Plan

## Verified source

- Bot entry and polling are in `apps/bot/src/index.ts` and `apps/bot/src/bot.ts`; grammY is the runtime.
- Customer catalog, public product tokens, stock freshness, ownership and order reads are in `packages/customer/src/index.ts`.
- Payment idempotency, immutable snapshots, payOS provider verification and outbox notifications are in `packages/payments/src/index.ts`.
- Database migrations are loaded from `supabase/migrations`; `DATABASE_URL` is the runtime database setting.
- Worker production entry currently registers catalog synchronization only. Supplier purchase remains behind the existing reviewed test/live fulfillment boundaries.

## Implemented plan

1. Register the real Telegram command menu after the polling webhook guard, preserving one polling consumer.
2. Add `/menu` and `/donhang` aliases while retaining existing commands.
3. Render product descriptions with Telegram `blockquote` entities and keep supplier data escaped from the public DTO.
4. Add server-backed quantity drafts with TTL, owner binding and cleanup on product change, command interruption, completion and expiry.
5. Present quantity presets 1–5 plus `Số khác`, validate positive integers, and calculate server-side totals before checkout.
6. Extend checkout to accept quantity, lock the product/user checkout, revalidate price/stock, snapshot quantity and total, and keep payment idempotent.

## Explicit dependency

Telegram digital goods require Telegram Stars (`XTR`). The repository has no Stars price field or invoice/pre-checkout/successful-payment adapter. No VND-to-XTR conversion, fake invoice, QR fallback or paid shortcut was added. Live Telegram payment therefore remains unavailable until that provider contract is configured.
