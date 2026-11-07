# P14 — Customer identity contract

## Trusted source and persistence

`ctx.from.id` is the only Telegram owner key. Runtime updates come from Telegram Bot API long polling using the Bot token; grammY does not turn arbitrary frontend identity claims into trusted senders. The Bot middleware accepts a non-bot sender in a private chat after update de-duplication and rate limiting (`apps/bot/src/bot.ts`). The chat ID is used only for draft/session scope; it is never written as customer ownership. A profile is upserted by `CustomerRepository.ensureCustomer` using the existing partial unique key on `customers.telegram_user_id`.

Migration `0023_customer_telegram_profile.sql` adds nullable `telegram_username`, `telegram_first_name`, `telegram_last_name`, and `telegram_profile_updated_at`. The fields are refreshed only when the trusted Telegram profile changes. No phone, email, payment notification name, or frontend supplied identity is accepted. ID-only checkout calls preserve an already observed profile.

## Admin DTO and policy

`AdminCustomerDto` and `AdminCustomerDetail` contain:

- `displayName`: observed first/last name for Owner, falling back to `@username`, then stable `Khách hàng #<uuid-prefix>`; ordinary Admin always receives the stable UUID fallback;
- `username`: `@username` for Owner when recorded; `null` for an ordinary Admin;
- `telegramIdMasked`: first two and last two digits only for Owner; `null` for an ordinary Admin;
- `identityState`: `RECORDED` when a profile was observed, even if optional metadata is absent; `NOT_COLLECTED` for legacy/unobserved profiles (the ID can still exist); `REDACTED` for ordinary Admin, regardless of whether metadata exists;
- `telegramProfileUpdatedAt`: Owner-only timestamp.

The raw Telegram ID is never returned. Customer order DTOs and public order access retain their existing redaction boundary. Backend membership from the verified Supabase token and `admin_users` decides the role; query parameters, headers, and UI state cannot elevate access. Owner list/detail reads write `CUSTOMER_IDENTITY_VIEWED` audit rows containing only scope and count, never PII.

Apply `pnpm db:migrate` before starting the updated Bot/API, then rebuild packages and restart the local stack. Runtime continues to use the workspace's single canonical `DATABASE_URL`. No new environment variable is required. Profile refresh stores only changed metadata; unchanged profiles do not advance `telegram_profile_updated_at`. A bounded process cache avoids repeated unchanged writes within five minutes.

## Query and ownership invariants

Customer detail uses an exact UUID predicate. Customer order aggregation and recent orders both use `orders.customer_id`; payment webhooks update an existing order and do not create or replace a customer. Existing `orders.owner_telegram_snapshot` and state transitions are unchanged.
