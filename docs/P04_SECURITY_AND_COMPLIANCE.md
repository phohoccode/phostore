# P04 security and compliance

P04 is deliberately closed to commercial Telegram digital-goods checkout. `PLATFORM_COMPLIANCE_BLOCKED` is exposed in every payment health/view contract. The test adapter is not a hidden live adapter and there is no fallback to a synthetic provider after a failed live call.

The runtime gates require TEST mode, bot TEST mode, a numeric Telegram user allowlist and a loopback PostgreSQL database. Production rejects synthetic QR enablement. All payment flags default off. No real provider credentials are loaded into the test adapter. `.env` is never edited by the implementation; `.env.example` contains placeholders only.

Ownership is checked from `ctx.from.id` and again in SQL against `owner_telegram_snapshot` for every payment callback. Group chats are rejected. Product tokens retain P03 HMAC verification; payment tokens are random 144-bit opaque identities and always require the DB owner check. All callbacks are bounded and rate limited. The payOS webhook body is limited to 64 KiB and has a per-IP window of 120 requests per minute with at most 4096 tracked IPs; excess new IPs receive 429 until windows expire. The limiter is local to one process, trusts no forwarded IP headers and is not a distributed ingress defense. Provider signatures are verified before durable projection.

Payment-event projections omit raw webhook, account number, bank details, checksum, supplier data and secrets. The pre-existing backend-only order cost snapshot remains private. Transaction references are retained only in the backend inbox/payment records for dedupe, and hashed in audit/admin DTOs. Admin reads inherit the verified P02 Supabase bearer and OWNER/ADMIN membership; they are read-only and expose TEST DTOs, hashes and bounded event history. Logs redact request bodies and provider credentials.

P04 never calls supplier purchase/delivery, never registers a webhook, never refunds, and never claims Telegram approval. A paid event creates only a blocked P05 job.

Official sources checked on 2026-11-02: [Telegram digital-goods payments](https://core.telegram.org/bots/payments-stars), [payOS documentation](https://payos.vn/docs/), [official Node SDK](https://github.com/payOSHQ/payos-lib-node). SDK methods/types and signing behavior were also verified against the installed 2.0.5 package and signed test responses. TEST transport coverage does not prove live merchant acceptance. Neither payOS sandbox access nor a provider sandbox transaction is claimed.
