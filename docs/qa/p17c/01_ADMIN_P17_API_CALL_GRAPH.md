# Admin P17 API call graph

## Resolution queue read

`apps/admin/src/app/orders/page.tsx` selects `tab=resolutions` and calls `LiveAdminDataProvider.getOrderResolutions()` from `apps/admin/src/lib/admin-data-provider.ts`.

The provider sends:

```text
GET /api/admin/order-resolutions?page=<n>&limit=<n>&status=<enum>&overdue=true
```

`apps/admin/src/app/api/admin/[...path]/route.ts` rejects browser Authorization headers, validates the path and query, reads the HttpOnly admin session, then obtains an authenticated `AdminServerClient`. It returns the standard `{data, requestId}` envelope with `Cache-Control: no-store`.

`packages/admin-server/src/index.ts` forwards:

```text
GET /admin/order-resolutions?page=&limit=&status=&overdue=
```

The Fastify route in `apps/api/src/order-resolution-routes.ts` validates the enum (`NONE`, `NEEDS_REVIEW`, `RECONCILING`, `SUPPLIER_UNKNOWN`, `REFUND_REQUESTED`, `REFUND_REVIEW`, `REFUND_PENDING_CONFIRMATION`, `REFUNDED`, `RESOLVED_DELIVERED`), bounded page/limit, and boolean overdue filter. `OrderResolutionService.list()` reads the PostgreSQL order projection, verified payment capture, refund request, supplier evidence redaction, stock freshness, recovery notice, delivery retry eligibility, and 24-hour SLA calculation.

## Resolution detail

Clicking a row opens `apps/admin/src/components/OrderResolutionDrawer.tsx`. It requests both:

```text
GET /api/admin/order-resolutions/<order UUID>
GET /api/admin/orders/<order UUID>
```

The first path reaches Fastify `GET /admin/order-resolutions/:id`, validates UUID and returns the bounded `AdminOrderResolutionDto`. The second reaches the existing order detail read model for its timeline. The drawer keeps payment, purchase, delivery and refund states separate and refreshes both reads after a conflict or mutation.

## Owner mutations

The drawer calls `LiveAdminDataProvider.updateOrderResolution()`:

```text
POST /api/admin/order-resolutions/<order UUID>/<REVIEW|PENDING_CONFIRMATION|REFUNDED|REJECTED>
Content-Type: application/json
X-CSRF-Token: <session-bound token>
Origin: same-origin
Body: { revision, reference?, hash? }
```

The Next BFF requires an active session, exact Origin, session-bound CSRF, JSON body, UUID and allowlisted action. The Admin Server client forwards exactly one non-retried mutation to:

```text
POST /admin/order-resolutions/<id>/<action>
```

Fastify requires the verified `owner` role, validates `revision` and the evidence pair, and calls `OrderResolutionService.ownerAction()`. The service takes a row lock, checks payment/fulfillment/refund state, revision and active delivery/purchase conflicts, writes the transition, audit event and idempotent recovery notification, then returns the refreshed DTO. `REFUNDED` is a separate fail-closed path: it requires an independently configured `TrustedRefundVerifier`, performs external verification outside SQL, then rechecks revision and state under a fresh row lock before the CAS update.

## Customer request path

`packages/customer/src/refund-request.ts` is used by `CustomerRepository.requestRefund()` and the Bot `refundrequest:<publicCode>` callback. It locks the owner-bound order, requires PAID, undelivered, non-refunded state and a verified signed payment capture, inserts one request with the immutable captured amount, writes the event/audit record and an outbox notification. It never changes payment to paid, never purchases from the supplier, and never marks the order refunded.

## Access boundaries

Admin reads require the server session and active admin membership. Mutations require Owner, same-origin CSRF and a fresh revision. Customer requests require the Telegram owner identity and public order code. DTOs omit Telegram credentials, supplier secrets, raw supplier responses and ZIP contents. Error responses preserve `{error:{code},requestId}` and HTTP 401/403/409/422/503 semantics.
