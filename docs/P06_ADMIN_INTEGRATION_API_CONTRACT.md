
# P06 Admin integration API contract

This Codex-owned contract is for Gemini's Admin integration. All paths are Fastify V1 under /admin; Next is a same-origin BFF under /api/admin. Success is { data, requestId }. Private responses use Cache-Control: no-store.

## Auth and transport

The BFF reads an encrypted HttpOnly Secure SameSite session, rejects browser Authorization and arbitrary upstream paths, and requires exact Origin plus session-bound CSRF for mutations. The server SDK sends a short-lived bearer to Fastify with no-store, redirect:error, request ID and bounded timeout. Fastify verifies Supabase and active admin_users membership. Missing identity is 401; inactive/non-admin membership is 403; dependency failures are 503. GET may refresh once and retry bounded 429/5xx; mutations are never retried.

## Endpoint contract

| Path | Query/role | Response |
|---|---|---|
| GET /admin/orders | OWNER/ADMIN; page 1..100000, limit 1..100, status, search, publicCode, from/to, dateField=createdAt|paidAt, channel=TELEGRAM_QR|TELEGRAM_STARS|WEBSITE|UNKNOWN, sort=createdAt|amountVnd, direction | AdminOrderPage; SQL pagination and stable id tie-break |
| GET /admin/orders/:id | UUID, OWNER/ADMIN | AdminOrderDetail; safe timeline hashes/reason codes and capability flags |
| GET /admin/customers and /:id | bounded page/search/date or exact UUID | AdminCustomerPage/Detail; Owner-only identity is masked and audited |
| GET /admin/overview | optional ISO from/to, max 366 days | AdminOverviewDto; Asia/Ho_Chi_Minh label |
| GET /admin/overview/revenue-timeline | range=today|last7days|last30days | timezone-aware integer VND timeline |
| GET /admin/payments*, /admin/fulfillment*, /admin/catalog/* | bounded filters, OWNER/ADMIN | read DTOs; no raw provider body/ciphertext |
| GET /admin/order-resolutions* | bounded page/status | refund/supplier resolution DTO and evidence capabilities |
| GET /admin/settings | OWNER/ADMIN | safe runtime projection |

Only returned capabilities may enable catalog, fulfillment or resolution controls. There is no force-paid, blind supplier retry, decrypt, arbitrary refund or raw-provider action.

## DTO semantics

    type AdminOrderDto = {
      id: string; publicCode: string; productTitle: string | null;
      quantity: number; amountVnd: number | null;
      createdAt: string; paidAt: string | null; updatedAt: string;
      channel: 'TELEGRAM_QR'|'TELEGRAM_STARS'|'WEBSITE'|'UNKNOWN';
      mode: 'TEST'|'LIVE'|'UNKNOWN';
      paymentStatus: string; orderState: string;
      purchaseStatus: string; deliveryState: string;
      refundState: 'NONE'|'REFUND_PENDING'|'REFUNDED'|'UNKNOWN';
      needsAttention: boolean; customerDisplay?: string;
    };

    type AdminOrderListQuery = {
      channel?: AdminOrderDto['channel'];
      dateField?: 'createdAt'|'paidAt';
      from?: string; to?: string; page?: number; limit?: number;
    };

UNKNOWN is a review bucket for legacy NULL or unsupported mappings. A null amount, paid timestamp, cost, wallet or worker state is missing evidence, not zero/online. Customer-facing DTOs never receive Admin fields.

## KPI definitions

Order count uses orders in the selected created range unless an endpoint explicitly selects paid time. Paid count/amount requires a recognized PAID receipt, VND-compatible snapshots and deduplicated payment inbox evidence. paidAt is payments.received_at for that receipt. Refund requested, reviewed, pending confirmation and confirmed are separate; approval is not actual refund. Supplier cost/profit is null if any included cost is missing. Ranges are half-open [from,to) and displayed in Asia/Ho_Chi_Minh. Omitting channel means ALL while UNKNOWN remains its own bucket.

Filters must execute in SQL before pagination/chart aggregation. The browser must not load a full table to calculate totals.

## Error/UI mapping

400 INVALID_QUERY or INVALID_DATE_RANGE -> validation state. 401 -> server redirect to login. 403 -> access denied without retry. 404 -> not found without enumeration. 409 stale version/revision -> refetch and operator decision. 429/503 -> unavailable/retry state without fake zero. 5xx -> requestId-only error with redacted provider details.

Read packages/contracts/src/admin.ts, packages/admin-server/src/index.ts, apps/api/src/admin-read-routes.ts and apps/api/src/admin-read-model.ts. Missing backend capability is a blocker, never a fake action.
