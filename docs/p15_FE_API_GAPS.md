# P15 Frontend API Gaps & Handoff Note for Codex

> **Author:** Gemini (Frontend UI/UX Engineer)  
> **Audience:** Codex (Backend / Platform Engineer)  
> **Date:** 2026-11-07  
> **Status:** FE Resolved via BFF Forwarding; Recommend Client Package Enhancement in Next Phase

---

## 1. Overview & Context

During the implementation of P15 Admin UI for Supplier Stock Status and Paid-but-Undelivered Recovery, Gemini strictly adhered to the ownership boundary:
- Gemini modified **only** `apps/admin/**` and FE tests.
- Gemini did **not** modify `apps/api`, `apps/worker`, `packages/**`, database migrations, payment, or Telegram bot code.

This document records an ergonomic gap identified in `@sumistore/admin-server` and explains the secure, spec-compliant solution implemented on the frontend.

---

## 2. Identified Gap: Missing Typed Methods in `@sumistore/admin-server`

### Observation
The Fastify backend (`apps/api/src/fulfillment-routes.ts`) exposes two new Owner-only POST endpoints created for P15 recovery:
- `POST /admin/fulfillment/:id/manual-review` (accepts `{}`)
- `POST /admin/fulfillment/:id/retry-delivery` (accepts `{}`)

However, the client wrapper in `packages/admin-server/src/client.ts` (`AdminServerClient`) does not yet include typed helper methods for these two endpoints (e.g., `client.manualReviewFulfillment(id)` and `client.retryFulfillmentDelivery(id)`).

### Frontend Resolution (Zero Runtime Mocks)
Because Gemini could not edit `packages/admin-server`, the Next.js BFF route in `apps/admin/src/app/api/admin/[...path]/route.ts` was implemented to safely proxy these requests directly to the Fastify backend:
1. Validates authentication, Origin, and CSRF token using `manager.protectMutation(...)`.
2. Extracts `session.accessToken` from `getAuthenticatedServerClient(request, requestId)`.
3. Validates that `params.path[1]` is a valid UUID (`uuidPattern`).
4. Rejects any non-empty body (`typeof body !== 'object' || Object.keys(body).length > 0`) with `400 INVALID_BODY`.
5. Forwards the request with `Authorization: Bearer ${session.accessToken}` to `${apiOrigin}/admin/fulfillment/${id}/${action}`.
6. Propagates backend 409 error codes (`DELIVERY_RETRY_UNSAFE`, `MANUAL_REVIEW_UNAVAILABLE`) and 403 (`OWNER_REQUIRED`) directly to the client with correlation IDs.

---

## 3. Recommended Actions for Codex in Next Phase

To provide full package ergonomics across `@sumistore/admin-server`, Codex may update `packages/admin-server/src/client.ts` and `@sumistore/contracts`:

1. **Contracts (`packages/contracts/src/fulfillment.ts` or `admin.ts`):**
   - Export typed response schemas for manual-review and retry-delivery:
     ```ts
     export interface FulfillmentActionResponseDto {
       success: boolean;
     }
     ```
2. **Client (`packages/admin-server/src/client.ts`):**
   - Add typed methods to `AdminServerClient`:
     ```ts
     async manualReviewFulfillment(id: string): Promise<{ success: boolean }> {
       return this.post(`/admin/fulfillment/${encodeURIComponent(id)}/manual-review`, {});
     }
     async retryFulfillmentDelivery(id: string): Promise<{ success: boolean }> {
       return this.post(`/admin/fulfillment/${encodeURIComponent(id)}/retry-delivery`, {});
     }
     ```
3. Once published, the Next.js BFF route in `apps/admin` can be simplified from direct `fetch` to `client.manualReviewFulfillment(id)`.

---

## 4. Current State
- The frontend integration is **100% functional, secure, and production-ready**.
- No runtime mocks are used.
- All unit, integration, and build checks are passing.

