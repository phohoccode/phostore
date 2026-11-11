# payOS 231 fix changelog

## Changed files

- `packages/payments/src/index.ts`: reserves through the existing PostgreSQL sequence and merchant authority; persists create outcome and reconciliation lease; distinguishes local intent creation from remote link creation; treats 231 and ambiguous transport results as recoverable; performs bounded GET with ownership checks; fails closed to manual review; suppresses QR/replacement checkout while a paid GET awaits a verified webhook; keeps purchase fulfillment webhook-only.
- `packages/payos/src/p04.ts`: uses signed live responses, exposes remote link amount/created time, computes a stable merchant fingerprint, disables SDK retries for create/get/cancel, and preserves safe provider diagnostics.
- `packages/contracts/src/payment.ts` and `apps/bot/src/bot.ts`: expose and log stage-aware checkout outcomes (`LOCAL_INTENT_CREATED`, `PAYOS_LINK_CREATED`, `PAYOS_LINK_REUSED`, `PAYMENT_UNKNOWN`, `RECONCILE_REQUIRED`, `FAILED`, `VERIFIED_PAYMENT_RECORDED`).
- `apps/bot/src/payments.ts` and `apps/bot/src/p04_payment.test.ts`: preserve normal QR-in-chat checkout; when reconciliation is required, hide QR/copy-transfer/cancel controls, retain the status check, and ask the buyer not to pay again.
- `supabase/migrations/0032_payos_order_code_authority.sql`: transactionally advances the existing sequence beyond all persisted codes, adds merchant authority and safe-integer checks for new writes, adds composite identity binding, durable reconciliation fields, and immutable PayOS binding guards.
- `packages/payments/src/payos-231.test.ts`, `packages/payments/src/index.test.ts`, `packages/payos/src/p04.test.ts`, `packages/database/src/payos-231-migration.test.ts`: concurrency, collision, recovery, webhook, retry, redaction, SDK, and migration regression coverage.
- `packages/database/src/testing.ts`: test-only `throughMigration` option allows seeding real pre-0032 data and applying the additive migration. Local-target validation and random-schema cleanup remain enforced.
- `scripts/payos-231-read-only.mts`: safe local/production-target metadata and incident-code SELECT-only audit, with optional signed GET.

## State policy

`CREATE_PENDING` reserves one local code. Validated create response becomes `PENDING/LINK_CREATED`. A 231 becomes `CREATE_UNKNOWN/ALREADY_EXISTS` and gets one durable reconciliation claim. Network, timeout, parse, 429, and similar ambiguous create results become `CREATE_UNKNOWN/UNKNOWN`. The original POST is never retried. GET claims use a 60-second lease, an immediate first attempt, then 1-second/5-second backoff; three total attempts persist across restarts. Authentication 401/403 requires manual review immediately. Rechecks occur through the existing check action; there is no new background polling service. An untouched unknown remains durable and blocks replacement checkout after TTL, rather than being declared unpaid.

A matching persisted link may become `PENDING/LINK_CREATED` only while unexpired and with QR/URL available. Missing identity, mismatches, expired/canceled/processing links, or PAID during unknown-create recovery become `PAYMENT_REVIEW/NEEDS_MANUAL_RECONCILIATION`. No branch increments the code and retries POST. A normally bound PENDING link that GET reports PAID stays PENDING/UNKNOWN while waiting for the verified webhook; QR/transfer instructions and replacement checkout are suppressed. This preserves the PENDING→PAID webhook path without treating GET as capture proof.

The signed webhook path still checks immutable owner/order/code, merchant, link, currency, exact paid amount and transaction reference. An early webhook with no persisted link additionally needs the signed exact unique public order description. Inbox events and purchase jobs stay deduplicated. Identity mismatches cannot update a captured PAID history.

Migration 0032 uses transactional `ALTER SEQUENCE RESTART`, with access-exclusive locks and the greatest existing sequence-next/payment-max/intent-max value. It does not use `setval` in production, lower an ahead sequence, recycle consumed gaps, or introduce another allocator. Safe-number/FK constraints are `NOT VALID` to preserve legacy rows while checking new writes. Existing state/identity triggers continue to apply. Apply only with all checkout writers quiesced; an exhausted sequence aborts the migration atomically.

Historical rows remain readable. Existing PAID, DELIVERED, REFUNDED, and other terminal history is not rewritten. A separate database using the same merchant still requires the shared authority policy documented in the rollout runbook; one database cannot prove remote uniqueness against old or external links.
