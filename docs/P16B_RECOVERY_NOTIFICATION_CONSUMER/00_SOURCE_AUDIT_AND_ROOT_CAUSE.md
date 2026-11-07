# P16B source audit and root cause

## Before

P15 creates `reconciliation_cases` and `recovery_notifications` from the same fulfillment transaction in `packages/fulfillment/src/index.ts` (`review`). The outbox is defined by `supabase/migrations/0024_supplier_stock_recovery.sql` with `UNIQUE(order_id,event)`, `PENDING/SENDING/SENT/UNKNOWN`, attempts, lease fields and `sent_at`. Recipient provenance is `orders.owner_telegram_snapshot`, checked against `customers.telegram_user_id`.

`PaymentEngine.recoveryNotifications()` was being called from the Bot polling loop (`apps/bot/src/bot.ts`). That consumer had no Worker capability, and therefore competed with the intended production fulfillment runtime. It also used a callback path separate from the P08 private transport. This was the production gap and duplicate-consumer risk.

## After

The call graph is now:

`signed payOS webhook -> PAID -> PURCHASE job -> FulfillmentEngine -> reconciliation case + outbox -> Worker beforeTick -> atomic claim/lease -> recheck -> TelegramPrivateTransport -> SENT/FAILED/PENDING/UNKNOWN`.

`RecoveryNotificationConsumer` is constructed only by `createFulfillmentRuntime` in LIVE mode and is invoked from the Worker runner's `beforeTick`. The Bot recovery poll is removed. The database claim is committed before Telegram HTTP; the lease token fences completion. The consumer rechecks payment, recipient, open reconciliation case, cutover/backlog authorization and non-delivered fulfillment before dispatch.

No Admin files were changed by P16B; existing Admin changes remain in the worktree for Gemini.
