# P14 — Final summary

## Changed

- Added nullable Telegram profile metadata in migration `0023_customer_telegram_profile.sql`.
- Updated the trusted Bot middleware and `CustomerRepository` to persist changing Telegram names/usernames idempotently.
- Added Owner-only masked identity projection, explicit redaction state, exact customer detail lookup, and privacy access audit rows to the Admin read model/routes and contracts.
- Bound display name, username, masked ID, fallback state, and privacy badge in the existing customer table and detail drawer. Added stale-detail request protection.
- Added focused customer, Bot, and Admin regression tests.

| Files                                                                                                             | Purpose                                                                     |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `supabase/migrations/0023_customer_telegram_profile.sql`                                                          | Nullable profile schema, no historical backfill.                            |
| `packages/customer/src/index.ts`, `index.test.ts`                                                                 | Profile normalization/upsert and ownership regression.                      |
| `apps/bot/src/bot.ts`, `p03.test.ts`                                                                              | Trusted sender capture, bounded cache, signed-webhook ownership regression. |
| `packages/contracts/src/admin.ts`                                                                                 | Admin-only identity DTO fields.                                             |
| `apps/api/src/admin-read-model.ts`, `admin-read-routes.ts`, `admin-read.test.ts`                                  | Role projection, masking, exact detail, audit and authorization regression. |
| `apps/admin/src/app/customers/page.tsx`, `src/components/CustomerDetailDrawer.tsx`, `src/types/dashboard-view.ts` | Existing list/drawer binding, privacy labels and stale-request protection.  |
| `tests/browser/customer-identity-real.mjs`                                                                        | Reproducible real-stack browser/Network checks without mocks.               |
| Four `docs/P14_*.md` files                                                                                        | Source audit, API/privacy contract, QA evidence and summary.                |

## Before and after

Before, the database had Telegram IDs but no profile columns, while the read model and UI returned only UUID/`Bảo mật PII`. After a trusted Bot interaction, Owner sees the observed display name and `@username` plus a masked ID; ordinary Admin continues to receive redacted identity fields. Legacy rows display a stable fallback until a later Telegram interaction supplies metadata.

Verified answers: Telegram User ID was already stored and is readable internally; raw ID remains excluded from Admin/public responses. First name and username have now been observed and persisted for the current real customer; last name is absent. A real Owner browser login displayed that customer's correct profile and matched all metrics/relationships against the canonical database. The final checks passed: `pnpm typecheck`, `pnpm lint`, `pnpm build`, all workspace tests with the fixture-safe process override, and the real browser script.

## Limitations and release gate

Raw Telegram IDs remain intentionally unavailable. Existing historical names cannot be reconstructed from payOS. The real-browser Owner flow passed against the running local stack; the only automated workspace exception is the pre-existing fulfillment fixture guard when the shared `.env` enables live purchase mode (the same suite passes with `PURCHASE_RUNTIME_MODE=disabled`). No payment, webhook signature, fulfillment, worker, order state, purchase contract, or encryption behavior was changed.
