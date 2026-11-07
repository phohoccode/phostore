# P11 audit findings

## Call graph
PostgreSQL `payments` + `payment_intents` + `orders` -> `AdminReadRepository.revenueTimeline()` -> Fastify `/admin/overview/revenue-timeline` (existing admin auth hook) -> Next.js `/api/admin/overview/revenue-timeline` BFF -> `LiveAdminDataProvider` -> `RevenueTimeline` -> existing `RevenueChart`.

## Findings
The existing overview only aggregates bounded `orders.created_at` and had no timeline DTO or chart render. The chart component existed and already supplied the required Recharts styling, but `page.tsx` did not import or render it.

## Revenue source decisions
The payment engine writes `payments.received_at=now()` only when a verified PAID event is accepted. The timeline uses that timestamp, `payments.status=PAID`, matching PAID intent/order state, LIVE mode, VND and PayOS amount equality. It does not use order creation time. Refund states are retained as current operational metadata; this repository has no refund payment ledger, so the timeline does not invent negative adjustments. Cost is `cost_price_snapshot_vnd * quantity`; any paid bucket containing a missing snapshot returns null cost/profit.

Evidence: migrations 0001 define payments.received_at, numeric snapshots and unique provider references; 0003 adds refund states; 0006 makes payment_intents.order_id and payment_id UNIQUE; 0010 permits LIVE and 0012 extends LIVE Telegram checkout. packages/payments/src/index.ts validates signatures, currency, association and amount before transitioning PAID; replays do not rewrite received_at. There is no provider settlement timestamp: received_at is application confirmation time, which can lag the bank transfer. No created_at fallback is applied to legacy records lacking receipt time. No fixture flag exists; TEST mode is excluded, and isolated fixtures never enter runtime tables.

Separate endpoint rationale: the existing overview permits custom creation-date ranges up to 366 days and its KPI contract measures orders created in that interval. Adding paid-time range controls there would silently change existing KPI semantics. The new endpoint has one SQL source, bounded to 30 days, and independent UI fetch/error state. KPI values may differ for orders paid on a later day; chart copy explicitly states confirmation-time and before-refund semantics. No monetary behavior or operational mutation was changed. No AGENTS.md was found in the workspace or parent. Existing pnpm package scripts and test isolation were reused.

The query filters the raw receipt timestamp before grouping, joins only the intent's canonical payment and never joins event/audit rows. UNIQUE constraints guarantee one row per order. REFUND_PENDING and REFUNDED remain in gross receipts, consistent with existing overview revenue; chargebacks and net refund amounts have no accounting model here. No index migration was added without representative production performance evidence.
