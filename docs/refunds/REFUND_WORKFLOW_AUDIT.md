# Refund Workflow Audit

Audit scope: customer request, signed payment capture, supplier purchase/escrow, fulfillment delivery, Admin BFF/API, database guards, audit log and Telegram recovery notification consumer.

## Root causes

1. The drawer exposed only the old four action names and the DTO exposed only booleans. It did not explain why a `RECONCILING` supplier outcome was blocked or which safe next step was available.
2. Rejection had no required reason in the API contract and the request row had no durable rejection-reason field.
3. Manual evidence previously consisted of reference/hash only. It lacked exact amount, method, transfer timestamp, notes and explicit confirmation.
4. The default runtime has no verified PayOS/bank refund capability. `REFUNDED` therefore remains fail closed behind `TrustedRefundVerifier`.

## State matrix

| State | Safe next action | Terminal? | Guard |
|---|---|---:|---|
| REQUESTED | REVIEW or REJECTED with reason | no | PAID, undelivered, revision |
| REVIEW + supplier uncertain | RECONCILE with redacted evidence | no | no supplier POST; no refund |
| REVIEW + supplier conclusively failed/no goods | RECORD_MANUAL_REFUND | no | exact capture amount, bank reference/hash, time, notes, confirmation |
| PENDING_CONFIRMATION | REFUNDED only via trusted verifier | no | provider binding, fresh capture/row lock, no delivery race |
| REFUNDED | read/history only | yes | append-only evidence |
| REJECTED | read/history only | yes | reason required |

Direct SQL status changes are protected by transition, evidence, snapshot immutability, duplicate reference and manual evidence constraints. The order refund state and payment capture remain separate. No path re-posts an ambiguous supplier purchase.

## Boundary review

The Next BFF rejects browser Authorization headers, validates path/body, session, Origin and CSRF before forwarding one mutation to the Fastify API. Fastify requires the Owner role and validates the action body. The service locks the order, checks revision and payment/delivery/supplier state, writes an append-only event/audit record, and enqueues one deduplicated owner notification. Customer `/orders` and Bot status use the same refund request status and never announce `REFUNDED` before verification.

No live DB migration, supplier request, payout, Telegram message or deployment was performed during this audit.

## Source evidence and call graph

| Layer | Evidence | Result |
| --- | --- | --- |
| Drawer | `apps/admin/src/components/OrderResolutionDrawer.tsx` | REVIEW previously hid rejection together with `canReview`; now rejection uses its own server capability, reconciliation saves a real event, and manual evidence is complete |
| Browser provider / server client | `apps/admin/src/lib/admin-data-provider.ts`, `packages/admin-server/src/index.ts:482` | Shared request types; one non-retried POST |
| BFF | `apps/admin/src/app/api/admin/[...path]/route.ts:562` | Existing HttpOnly session/Origin/CSRF gate, action/body allowlist extended |
| API | `apps/api/src/order-resolution-routes.ts:39` | Owner-only mutation, per-action fields, 422 for missing rejection reason; read capability masked for non-Owner |
| Service | `apps/api/src/order-resolution.ts:149` | Order/request lock + revision, supplier/escrow/history fences; reconciliation writes audit without claiming supplier success |
| Finalization | `apps/api/src/order-resolution.ts:223` | Independent verifier followed by fresh locked capture/evidence/dispatch/supplier rechecks; default runtime has no verifier |
| Database | `supabase/migrations/0026_p17_order_resolution.sql`, `0027_p17_refund_guards.sql`, new `0037_refund_evidence_contract.sql` | Existing transitions preserved; normalized reference uniqueness, mandatory rejection reason for new writes, exact manual amount and frozen evidence |
| Notification | `packages/fulfillment/src/recovery-notifications.ts:24` | Missing REFUNDED consumer eligibility/claim fixed; rejection includes customer reason; same lease/dedupe/UNKNOWN handling |
| Customer | `packages/customer/src/refund-request.ts`, `packages/customer/src/order-access.ts`, `apps/bot/src/presenters.ts` | Signed captured payment, private owner binding and consistent REQUESTED/REVIEW/PENDING_CONFIRMATION/REFUNDED/REJECTED projection preserved |

## Current action → transaction → notification matrix

| Action | Validation/transaction | Events and visibility |
| --- | --- | --- |
| Customer request | Owner/order + signed capture under order lock, unique request/order | REQUESTED event/audit/outbox; Bot and P10 status |
| REVIEW | Owner + REQUESTED + revision | REVIEW event/audit/outbox; no payout or source call |
| RECONCILE | Owner + REVIEW + evidence fingerprint + note; locked state snapshot | RECONCILE append-only event/audit and revision increment; Admin timeline only |
| PENDING_CONFIRMATION | Verified exact capture, no supplier goods/ambiguity, no dispatch/uncertain history | Sets refund pending and freezes evidence; deduplicated pending notice |
| RECORD_MANUAL_REFUND | Same guards, exact VND amount/method/time/notes/explicit transfer confirmation; unique reference | Pending state, one immutable manual record, audit and pending outbox; never reports success |
| REFUNDED | Independent verifier + fresh CAS/locked signed-capture and conflict checks | Verified event/audit + REFUNDED outbox; historical payment stays PAID |
| REJECTED | REQUESTED/REVIEW only + customer-facing reason + revision | Rejected event/audit and reason in owner notice; cannot cancel a pending external outcome |

## Runtime evidence and deployment boundary

`scripts/refund-audit-read-only.mts` was run against the `DATABASE_URL` selected by the current workspace `.env`. It executes `BEGIN READ ONLY` and outputs only aggregate states and schema flags. [Evidence](evidence/runtime-read-only.json): local Docker fingerprint `7af604505c3e96ba`, **zero refund requests and zero refund notifications**, no duplicate reference groups or unverified terminal rows. The new columns are absent on that persistent target; 0037 was exercised only in isolated schemas. This target cannot prove the live screenshot's order state or that the VPS uses the same database. The existing purchase audit separately reported production schema drift; no new live acceptance claim is made here.

## Migration/repair procedure

Use the existing checksum-verified forward migration/deployment tooling after the operator authorizes the target. Take the normal encrypted DB backup; preflight normalized duplicate references and required privileges; apply 0037 transactionally and re-run readiness/API read checks. Historical rejected rows may keep a null reason via a `NOT VALID` constraint; no reason is fabricated. New inserts/updates must satisfy the constraint. Duplicate historical references abort the unique-index migration and require evidence-driven forward repair; do not rewrite applied SQL or delete history to pass it. Tests cover upgrade from 0036, preservation of historical rejection rows and repeat application. Rollback means disable new actions or apply a reviewed forward repair, never drop evidence tables or reset production.

## Remaining release blockers

The same safety blockers remain real: official supplier lookup/no-debit/reversal semantics, independent merchant/bank refund verifier and recipient/settlement/freshness proof, and an explicitly approved live smoke with named environment/order/budget/private recipient. A reconciliation note is not an authority to relabel supplier ambiguity. The fixture and browser prove an executable next step for REVIEW and immutable bookkeeping; they do not prove bank settlement or a completed refund in the default runtime.
