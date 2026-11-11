# Chat cleanup deploy and rollback

## Deploy

1. Apply `supabase/migrations/0030_telegram_navigation_sessions.sql` before starting the new bot image. The migration is additive and stores navigation metadata only.
2. Build and start the existing Docker Compose bot service with exactly one polling consumer. Keep API, worker and admin services on their existing settings; do not run polling and webhook at the same time.
3. Confirm readiness and inspect structured logs for `navigation.render`, `navigation.edit`, `navigation.delete`, `stale_callback` and `protected_message_skip`. A delete failure is a UI hygiene warning, not a fulfillment failure.
4. Exercise a staging/private test chat. Verify a checkout QR remains visible/recoverable and that a worker-delivered document, JSON/ZIP and instructions remain after `/start`, menu navigation and a second order.

Example commands (adapt service names to the current compose file):

```powershell
docker compose build bot
docker compose up -d --no-deps bot
docker compose ps
docker compose logs --since=10m bot
```

Do not expose tokens or payment payloads in logs. Keep the existing VPS shared Nginx and other services untouched.

## Rollback

1. Stop the new bot consumer before starting the previous image; keep a single polling consumer.
2. Roll back the bot image/code and restart only that service. Leave migration `0030` in place: the old code ignores the additive table, and removing rows is unnecessary.
3. Do not delete Telegram messages or truncate delivery tables. Worker delivery and recovery message IDs remain durable and can be inspected independently.
4. If a navigation row points to a manually deleted message, the next edit rejection detaches it and sends a fresh screen. This does not affect payment, webhook or fulfillment state.
5. If rollback is needed during an active payment, keep the QR and use `/orders`/the existing payment callbacks; never cancel or recreate an order solely because the bot image changed.

After rollback, verify one polling process, worker queue health, delivery parts with their message IDs, and the absence of duplicate fulfillment sends. Capture the structured log interval for the incident report.
