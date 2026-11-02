# PRD - SumiStore Telegram Bot + payOS website (P00)

Status: P00 discovery and architecture. No live transaction or production business logic. Date: 2026-11-02.

## Product decision

The business wants a VND VietQR payOS checkout, automatic SumiStore purchase, delivery, private supplier data, and admin-controlled sale prices. Digital goods sold inside a Telegram bot or mini app must use Telegram Stars (XTR) under the official Telegram digital-goods policy. Therefore payOS QR inside the bot is **COMPLIANCE_BLOCKED**. The production VND channel is an independent website. The bot provides menu, catalog, safe customer linking, order lookup, support, and notifications. A direct in-bot digital-goods checkout requires a separate Stars adapter and a later decision; the bot must not redirect users to a web page only to avoid Stars.

## MVP goals

1. Telegram `/start`, categories, product detail, order status, and support.
2. Sync categories, products, stock, cost, and balance from SumiStore Partner API v1.
3. Admin sale price per product; immutable sale/cost snapshots on an order.
4. Website payOS link/QR with backend-owned order code, amount, and expiry.
5. Signed webhook verification and provider reconciliation; duplicates are no-ops.
6. Durable purchase, stable `partner_ref`, reconciliation after uncertain supplier results, and safe delivery.
7. Protection against duplicate orders/events, concurrent workers, timeout, crashes, late payment, and cross-customer reads.
8. Dashboard for products, pricing, orders, balance, revenue, and estimated gross profit.

V2 is excluded: advanced search, favorites, coupons, VIP, marketing opt-in, advanced reports, ratings and advanced ticketing.

## Requirements and acceptance

| ID | Requirement | P00 acceptance |
|---|---|---|
| F01 | Telegram UX | Menu/catalog/orders/support; ownership checks; expiring one-time web link. |
| F02 | Supplier sync | Upsert catalog/balance; never overwrite admin sale price; new products disabled. |
| F03 | Pricing | Positive VND integer, margin warning, immutable snapshots. |
| F04 | Website payOS | QR/link only on website VND channel; in-bot digital QR remains compliance blocked. |
| F05 | Payment | Verify signature/order/amount/status; return URL is UX only; atomic payment + job insert. |
| F06 | Purchase/delivery | One intent and stable ref; uncertain result becomes reconciliation; delivery retry never buys again. |
| F07 | Reliability | Postgres lease/CAS/locks, crash recovery, audit trail and manual review. |
| F08 | Dashboard | Overview, Products, Orders, Reports, Settings with public/private field separation. |

## Actors and non-goals

Customer sees sellable catalog and own orders. Admin controls products, price, sell switch, reconciliation and settings. Worker has server-only least privilege and no UI. There is no exactly-once claim while supplier idempotency is unverified, no automatic refund while supplier outcome is unknown, and no live payment or purchase in P00.
