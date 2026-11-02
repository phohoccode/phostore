# P04 payment API contract — Codex → Gemini

Status: backend TEST-only. `PLATFORM_COMPLIANCE_BLOCKED` for commercial payOS digital-goods checkout inside Telegram. No live payment evidence. Do not label TEST metrics as real revenue. `apps/admin/**` is Gemini-owned; Codex does not edit or build it.

Types: `import type { PaymentView, PaymentStatus, PaymentPage, AdminPaymentListItem, AdminPaymentDetail, PaymentEventSummary, PaymentHealth, PaymentMetrics, PaymentDataProvider } from '@sumistore/contracts'`. Use existing workspace dependency; if missing, Gemini may run `pnpm --filter @sumistore/admin add @sumistore/contracts@workspace:*`. No new UI dependency is required. P02 product/wallet and P03 public DTO names remain unchanged.

All `/admin/*` routes below require the existing P02 verified Supabase bearer plus active local `admin_users` OWNER/ADMIN. Never send a service-role key to the browser. No CORS relaxation, anonymous reads, cookie-based mutation or refund/settlement endpoint exists. BFF must preserve server authentication. Missing/invalid/membership-denied auth returns 401 (`admin_auth_required`); malformed inputs return 400. No 403 role escalation fallback exists.

| Method | Path | Inputs | Data |
|---|---|---|---|
| GET | `/admin/payments` | page=1, limit=25 (max100), optional status | `PaymentPage` |
| GET | `/admin/payments/:id` | internal intent UUID, admin only | `AdminPaymentDetail` |
| GET | `/admin/payments/summary` | none | `PaymentMetrics` |
| GET | `/admin/payments/health` | none | `PaymentHealth` |
| GET | `/admin/payments/reconciliation` | page, limit | `PaymentPage` filtered PAYMENT_REVIEW |

Success envelope: `{data: DTO, requestId: string}`. Payment validation/domain failure: `{error:{code:'INVALID_QUERY'|'INVALID_ID'|'PAYMENT_NOT_FOUND'|'PAYMENT_INTERNAL_ERROR'},requestId}` with 400/404/500. Authentication retains P02's `{error:'admin_auth_required',requestId}`. Unknown mutation route returns 404; there is no manual-paid/refund/cancel-admin operation. All responses are no-store.

```ts
type PaymentStatus = 'CREATE_PENDING'|'CREATE_UNKNOWN'|'PENDING'|'PAID'|
 'EXPIRED'|'CANCELED'|'PAYMENT_REVIEW'|'FAILED';
type PaymentView = {
 token: string; publicCode: string; title: string; quantity: number;
 amountVnd: number; expiresAt: string; status: PaymentStatus;
 mode: 'TEST'; policy: 'PLATFORM_COMPLIANCE_BLOCKED';
};
type AdminPaymentListItem = PaymentView & { id:string; createdAt:string; updatedAt:string };
type PaymentPage = { items:AdminPaymentListItem[]; page:number; limit:number; total:number };
type PaymentEventSummary = { id:string; kind:string; previousStatus:PaymentStatus|null;
 nextStatus:PaymentStatus|null; referenceHash:string|null; createdAt:string };
type AdminPaymentDetail = AdminPaymentListItem & { events:PaymentEventSummary[]; purchaseBlocked:true };
type PaymentMetrics = { currency:'VND'; mode:'TEST'; paidCount:number; paidAmountVnd:number; reviewCount:number };
type PaymentHealth = { mode:'DISABLED'|'TEST'; policy:'PLATFORM_COMPLIANCE_BLOCKED';
 liveEnabled:false; pendingInbox:number; lastEventAt:string|null };
```

Example **TEST DTO, not live evidence**:

```json
{"data":{"items":[{"id":"00000000-0000-4000-8000-000000000001","token":"opaque-24-character-token","publicCode":"SSTEST01","title":"Gói kiểm thử","quantity":1,"amountVnd":25000,"expiresAt":"2026-11-02T12:00:00.000Z","status":"PENDING","mode":"TEST","policy":"PLATFORM_COMPLIANCE_BLOCKED","createdAt":"2026-11-02T11:45:00.000Z","updatedAt":"2026-11-02T11:45:00.000Z"}],"page":1,"limit":25,"total":1},"requestId":"opaque-request-id"}
```

Translations: CREATE_PENDING “Đang chuẩn bị”; CREATE_UNKNOWN “Chưa rõ kết quả tạo QR”; PENDING “Chờ thanh toán”; PAID “Đã thanh toán (TEST)”; EXPIRED “Hết hạn”; CANCELED “Đã hủy”; PAYMENT_REVIEW “Cần đối soát”; FAILED “Thất bại”. CREATE_PENDING and FAILED are reserved failure/compatibility states; normal P04 checkout commits CREATE_UNKNOWN before provider I/O.

VND fields are safe integers. Empty catalog/payment history returns empty items and zero TEST aggregates, not fake demo amounts. `lastEventAt=null` means no event; event states/reference hash can be null for creation or unknown-order events. The detail returns up to 100 events (bounded); lists order by createdAt DESC, id. There are no QR, checkout URL, invoice payload, account/bank fields, raw charge reference, Telegram ID, supplier ID/cost/balance or credentials in these DTOs. `token` is an opaque owner-checked callback identity, not authorization.

The signed test webhook is `POST /webhooks/payos`, not an admin UI mutation. SDK verification precedes durable inbox commit. Invalid signature is 400; durable processing/storage failure is 503, allowing provider retry. Successful processing is `{code:'00',desc:'success'}`. Unknown signed confirmation/test order codes are recorded for review and acknowledged without creating a paid order. Return/cancel URL visits never mark paid.

The endpoint rejects bodies over 64 KiB with 413 and limits each direct client IP to 120 requests/minute with 429 and `Retry-After: 60`. A stored but unprocessed event is not acknowledged with 200. Runtime uses a public synthetic test checksum and loopback binding only; never expose this test endpoint publicly.

Gemini integration note: the UI handoff currently describes additional mock fields/filters (Telegram username, raw payOS identifiers, signature badges, date/search filters, manual-paid and refund buttons). Those are not backend capabilities. Invalid signatures are rejected before persistence and do not create a PAYMENT_REVIEW row; duplicate webhook delivery is normally idempotent, not a reconciliation error. Backend `PENDING` is a payment-intent status; `PENDING_PAYMENT` is a different order state. Do not invent data for missing fields or label TEST aggregates as money received. The UI shell's “Sandbox” label is not evidence of a provider sandbox or live connection.

Runtime payment admin routes are provisioned only on an explicitly configured local DB in P04; without that, authenticated callers may see 404. With local DB and flags OFF, health is DISABLED and reads remain truthful. Live provider configuration, production webhook registration, Telegram device tests and transactions are NOT RUN. `PaymentDataProvider` is an interface for Gemini, not a connected React implementation or mock fallback.
