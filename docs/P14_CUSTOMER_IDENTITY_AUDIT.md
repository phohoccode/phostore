# P14 — Customer identity audit

## Evidence before changes

Read-only aggregate inspection of the canonical development DATABASE_URL found 1 customer, 1 non-null/unique Telegram ID, no email, 13 linked orders, zero missing customer relationships, zero null ownership snapshots and zero snapshot/customer-ID mismatches. Payment states: 5 LIVE TELEGRAM_QR PAID orders totalling 45000 VND; 8 LIVE TELEGRAM_QR PAYMENT_EXPIRED orders totalling 363000 VND. The five paid orders are PURCHASED/DELIVERED; the eight expired orders are NOT_QUEUED/NOT_READY. These are observed states, not assumed from the UI. No raw IDs, names or account credentials were printed.

The customers schema contains only id, email, telegram_user_id, created_at, updated_at. Its partial unique index `customers_telegram_user_id_uidx` prevents duplicate non-null Telegram IDs. No name/username/profile timestamp columns exist. No duplicates were found. The schema therefore cannot recover historical Telegram names from these records.

## Original call graph and root causes

The references in this section describe baseline commit `0c21548`, before P14 edits.

- `apps/bot/src/bot.ts:109`: test allowlist, verified sender presence, private-chat guard, rate limit and update deduplication precede handlers. Group messages are rejected before customer work. `/start` at `:252` calls `ensureCustomer(String(ctx.from.id))`; checkout at `:367` passes the same sender owner, never a frontend-supplied ID.
- `packages/customer/src/index.ts:91`: `ensureCustomer` only inserts telegram_user_id. It does not persist `first_name`, `last_name` or `username` from the Telegram update.
- `packages/payments/src/index.ts:274`: checkout inserts/looks up the customer by telegram_user_id before inserting orders, even if `/start` was not called. The resulting customer UUID is written to `orders.customer_id` and the same sender is sealed into `orders.owner_telegram_snapshot`. The immutable order trigger in migration 0006 protects those values. This is before payment confirmation; payOS is not the identity source.
- `packages/customer/src/index.ts:276`: `/orders` joins customers by the Telegram sender ID and checks the ownership snapshot. Public web access in `order-access.ts` independently checks grant/session, customer UUID and Telegram snapshot equality.
- `apps/api/src/admin-read-model.ts:309`, `:446`: customer list SQL selects UUID/aggregates only; `mapCustomer` returns no identity fields. `getCustomer` uses the same projection plus recent orders.
- `apps/api/src/admin-read-routes.ts:135`: the existing list/detail endpoints inherit the real OWNER/ADMIN bearer membership guard (`apps/api/src/server.ts:214`, `apps/api/src/admin-auth.ts:61`). `packages/admin-server/src/index.ts:408` and the Next BFF (`apps/admin/src/app/api/admin/[...path]/route.ts:281`) only forward typed customer DTOs using the server session (`apps/admin/src/lib/server/session.ts:246`).
- `apps/admin/src/app/customers/page.tsx:60`: maps the UUID into the customer label and username and hardcodes `Bảo mật PII`. `apps/admin/src/components/CustomerDetailDrawer.tsx:95` and `:150` hardcode the hidden badge and ID text. Thus both absent collection and deliberate projection/UI redaction are present; this is not a payment webhook or session failure.

## Privacy policy

Existing P07 contracts/UI handoffs intentionally omit raw Telegram IDs, phone/email and fulfillment secrets (`docs/P07_CONTRACT_READY.md`, `apps/admin/P07_UI_GAP_AUDIT.md`, P07 provider/QA documents). Existing payment, order and fulfillment DTOs retain that boundary. P14 adds a narrow Owner-only profile projection for customer list/detail: names/username when observed and a **masked** Telegram ID, never raw ID. Ordinary Admin still receives redacted identity fields and a stable fallback label. Role selection must come from the verified backend identity, not headers, query flags or frontend state. Owner identity access is audited without logging PII/search terms.

No migration history is rewritten, customers merged, historical ownership/state changed, or names inferred from provider/payment data. Missing legacy names remain unknown until a trusted Bot interaction supplies them. No public endpoint gains identity fields.

## Implementation and verification after the audit

- `supabase/migrations/0023_customer_telegram_profile.sql` adds the four nullable profile columns without rewriting prior migrations.
- `packages/customer/src/index.ts:93` normalizes and idempotently upserts only the Telegram profile supplied by the trusted Bot middleware.
- `apps/bot/src/bot.ts:109` caches a bounded profile hash and uses `ctx.from.id`; group updates stop before customer work.
- `apps/api/src/admin-read-model.ts:312` projects identity by verified role, masks the ID at `:459`, and uses an exact UUID predicate for detail reads at `:370`.
- `apps/api/src/admin-read-routes.ts:143` passes the backend role and records Owner identity access in a PII-free audit row.
- `apps/admin/src/app/customers/page.tsx:61` and `apps/admin/src/components/CustomerDetailDrawer.tsx:160` bind the existing list/drawer to the new DTO and preserve the privacy badge.

After the migration, the canonical database still has one customer and zero duplicate Telegram IDs. The initial audit observed 13 orders (5 PAID/45,000 VND and 8 PAYMENT_EXPIRED/363,000 VND). A later live runtime read during browser QA observed one additional PAYMENT_EXPIRED order; the current aggregate is 14 linked orders, 5 PAID/45,000 VND and 9 PAYMENT_EXPIRED/536,000 VND. This difference is reported as an observation; no order was created or modified by the P14 source change. Current ownership checks remain 14/14 linked, zero null snapshots, and zero snapshot/customer mismatches. The current profile has one observed username and first name; last name remains absent. No raw values were printed.
