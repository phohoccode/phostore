# P02 identity and ownership policy

`customers.id` is the canonical business owner. `customer_identities` maps verified provider subjects to that owner with a unique `(provider, provider_subject)` constraint. `SUPABASE` is the authenticated Supabase user UUID; `GOOGLE` and `TELEGRAM_OIDC` are provider subjects recorded only after Supabase verification; `TELEGRAM_BOT` is the numeric Bot identity backfilled from existing customer rows or attached by the existing two-sided challenge flow.

Orders remain owned by `orders.customer_id`. Historical Telegram orders are therefore visible only after the authenticated Supabase identity resolves to the same customer, or after the existing verified Bot link has attached that identity. For a verified numeric Telegram OIDC `sub`, the repository may attach the OIDC identity to the exact existing `TELEGRAM_BOT` owner; it never matches a username, display name, avatar, email supplied by a client, or a client supplied Telegram ID. An opaque/non-numeric OIDC subject remains separate until a two-sided link is completed.

The explicit Bot challenge can attach an empty web profile to an existing Bot-only customer. It requires one Supabase identity on the web profile, no web-side orders or legacy order-access records, no existing Bot identity on that profile, and no web identities or email on the Bot customer. Only web identities and auth sessions move to the historical Bot customer; orders, payments, legacy grants and fulfillment records retain their owner. Outstanding transactions for the old web profile are invalidated. Other conflicts fail closed with `ACCOUNT_MERGE_REVIEW_REQUIRED`.

The link challenge has a short expiry, stores only a hash, binds the verified Bot update's `ctx.from.id`, consumes atomically and serializes the web customer and Bot subject with advisory locks. Bot middleware skips profile provisioning for link commands. Invalid/expired codes, account conflicts and transient failures have distinct Bot responses and safe reason-code logs.

The OIDC provisioning path also handles customers created after migration 0038 whose canonical `telegram_user_id` exists before the derived `TELEGRAM_BOT` identity row is present. The first numeric Telegram OIDC login attaches that exact owner; repeat login remains idempotent, and a different Supabase subject still fails closed.

Customer routes authorize every query with the resolved `customer_id`. Detail and delivery lookups return the same not-found envelope for an unknown or another customer's reference. Delivery eligibility is a read projection over authoritative payment, purchase, fulfillment, refund and delivery-part state; it never retries supplier purchase or resends Telegram delivery.

Unlink and automatic email-based merging are intentionally unsupported in P02. Provider subjects, access tokens, session ciphertext, owner Telegram snapshots, supplier identifiers and fulfillment ciphertext are never returned by the public Customer DTOs.
