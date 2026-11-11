# Telegram chat message lifecycle

## Classification

The bot treats Telegram messages as four separate lifecycles:

| Class | Producers | Cleanup policy |
|---|---|---|
| `TRANSIENT_NAVIGATION` | `/start`, menu, catalog, product, quantity, order status and support screens | One active message per `(owner, chat)`. Text screens edit in place. A send replacement is recorded only after success, then the previous tracked ID is deleted. |
| `REPLY_HOME` | Home screen with the persistent Reply Keyboard | Sent as a new message because Telegram cannot attach a Reply Keyboard through `editMessageText`; the previous tracked navigation ID is deleted after the send succeeds. |
| `PENDING_PAYMENT` | Checkout QR/photo or text fallback, payment status and cancellation | Never registered as transient navigation. A pending QR remains recoverable through the order and `payqr` callback. A failed send leaves the previous screen intact. |
| `FULFILLMENT_PERMANENT` / `IMPORTANT_NOTIFICATION` | Worker delivery text, JSON/ZIP/document, captions, warranties, recovery notices | Never edited or deleted by bot navigation. Worker stores every delivery part and recovery Telegram message ID and sends `protect_content: true`. |

User-authored messages are never deleted.

## State and ownership

`telegram_navigation_sessions` stores only `chat_id`, owner ID, message ID, message kind, version and timestamp. It contains no payment payload, credentials, files or order secrets. The process cache avoids a database read after the first update; a restart reloads the one persisted anchor. All operations use the private-chat owner and chat IDs separately.

A per-chat queue serializes renders. A callback whose message ID differs from the active anchor is stale: it is acknowledged, logged, and rendered against the current state. Recovery callbacks use `notice:ordercheck:...`, `notice:refundrequest:...` and `notice:orderopen:...`; these callbacks always send a new navigation result and never edit the source notification.

## Replacement algorithm

```text
callback/command
  -> ACK callback immediately
  -> load active navigation metadata
  -> text screen + matching text anchor: edit in place
  -> text/photo or Reply Keyboard change: send new message
       send succeeds -> persist new navigation ID -> delete old tracked ID
       send fails    -> retain old ID and surface the safe error screen
  -> delete failure: keep the new UI and record navigation.delete failure
```

Only IDs returned by the navigation session are eligible for deletion. There is no history scan, range deletion, or “last N messages” cleanup. Payment and fulfillment IDs never enter this table.

## Telegram error behavior

`message is not modified` is a no-op. A confirmed edit rejection (`not found`, `can't be edited`, no text/caption) detaches the stale anchor and falls back to a new screen. Send failures do not advance the session. Delete failures are observable but do not block the new screen. Telegram 429 handling remains bounded by the existing reliability wrapper.

## Files

- `apps/bot/src/navigation.ts`: queue, cache, persistence and safe replacement.
- `apps/bot/src/bot.ts`: edit/send decision, stale/protected callback handling and telemetry.
- `apps/bot/src/payments.ts`: returns sent message IDs; QR is kept outside navigation.
- `packages/fulfillment/src/delivery.ts` and `recovery-notifications.ts`: durable protected delivery IDs and `notice:` callbacks.
- `supabase/migrations/0030_telegram_navigation_sessions.sql`: minimal tracking table.
