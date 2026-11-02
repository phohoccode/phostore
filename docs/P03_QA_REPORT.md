# P03 QA report

Date: 2026-11-02. `apps/admin/**` was not edited, formatted, generated or built by Codex. Existing `.env` was not read or overwritten.

## PASS

- `pnpm install --frozen-lockfile`
- `pnpm -r --filter '!@sumistore/admin' typecheck`
- `pnpm -r --filter '!@sumistore/admin' build`
- `pnpm lint`, `pnpm format:check`, `git diff --check`
- `pnpm -r --filter '!@sumistore/admin' test`: P01/P02 regression plus 8 customer repository tests and 18 bot tests; all passed against loopback PostgreSQL.
- `pnpm test:smoke`: health/readiness and anonymous admin boundary checks passed.
- `pnpm test:p03:local`: real local P02 read model check passed (`505` rows, `0` published/visible in the current database); no upstream calls and no writes.

All final commands exited 0. Total: **82 passed**, 0 failed. Breakdown: config 6, security 3, database 6, supplier transport/schema 14, catalog 11, API/auth 11, customer repository 8, bot 18, worker 2, payOS disabled-boundary 3. Packages with no tests are excluded. Node reported the existing dependency `punycode` deprecation; it did not fail checks.

Database URL for QA was the explicit Compose loopback target on port 54329; tests create/drop isolated schemas with the existing migration harness. No remote connection or remote migration was attempted. Telegram API calls in tests are intercepted, including callback acknowledgements; those results are simulated transport evidence, not real Telegram delivery.

During implementation, initial checks found missing workspace links, the grammY/native AbortSignal type mismatch, control-regex lint, CRLF diff whitespace and an overflow test attempting to modify an immutable order snapshot. These were corrected; the final regression inserts a separate overflow record, preserving the snapshot constraint.

Covered: empty/unpublished catalog, approved text, VND formatting, pagination, HMAC callback tampering/rotation/deletion, stale/unknown/out-of-stock/null-price/cost-review guards, identity-scoped orders, group privacy, duplicate updates, rate limiting, Telegram 429, edit fallback, consumer lock and no payment/order writes.

## NOT RUN

Real Telegram app/manual messages, webhook registration, remote migration, payOS, Telegram Stars, supplier POST/order, fulfillment, deployment and production polling were not run.

The current local read model has no published products, so the real local smoke did not render a live product; deterministic DB tests cover the approved-product path.

## Acceptance matrix

| Requirement                                   | Result / evidence                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| Start + menu/navigation/back                  | PASS; bot routes through actual grammY updates                           |
| All-unpublished empty state                   | PASS; SQL publish flag disabled                                          |
| Approved product + VND                        | PASS; authenticated P02 repository approval and 25.000 VND output        |
| Null price cannot preview                     | PASS; list excludes, old detail unconfigured                             |
| Null stock not unlimited                      | PASS; UNKNOWN and no preview                                             |
| Stale, disabled, out of stock                 | PASS; fresh DB re-read blocks preview                                    |
| Stable product/category pages                 | PASS; 8 products across 3 pages, unique tokens; category next/back       |
| Callback tampering/deleted/malformed/quantity | PASS; unavailable and acknowledged                                       |
| User A vs B order ownership                   | PASS; actual SQL join and callback identity validation                   |
| Group privacy                                 | PASS; no order content; test-mode groups silent                          |
| Preview no transaction                        | PASS; orders/payments/purchases/fulfillments/jobs remain zero            |
| Supplier/private field separation             | PASS; DTO whitelist + source sentinels + plain-text transport assertions |
| Dedupe/ack/429/edit fallback                  | PASS; concurrent DB claim and grammY transport tests                     |
| Test allowlist                                | PASS; unlisted updates produce no send/ack                               |
| P01/P02 regression + API smoke                | PASS; counts and commands above                                          |

Health remains UNKNOWN; no heartbeat was fabricated. No admin contract or API auth was relaxed. There was no exact-secret-value scan against `.env` in P03 because that file was deliberately not read; tests assert field separation and absence of known private sentinels instead.

## Payment/compliance gate

P03 creates no payment, invoice, checkout URL, order or delivery. Direct Telegram digital-goods sales require a future Telegram Stars adapter; payOS VietQR belongs to a genuinely separate website channel. Choosing either is a P04 decision and must not be enabled by `SALES_ENABLED` or `LIVE_PURCHASE_ENABLED` in P03.
