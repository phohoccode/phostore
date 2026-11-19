# Order resolution service boundaries

`apps/api/src/order-resolution.ts` is the compatibility facade for `get`, `list`,
`request` and `ownerAction`. It also re-exports the existing error class, operator
text validator and trusted verifier types. Fastify retains authentication, the
Owner mutation gate and action-specific body validation in `order-resolution-routes.ts`.

## Module ownership

All implementation modules are under `apps/api/src/order-resolution/`:

| Module                   | Responsibility                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `read-model.ts`          | Owner-scoped detail, redacted timeline, queue filters and parallel page/count reads                                      |
| `projection.ts`          | Existing resolution DTO and advertised action capabilities; capabilities are read hints, never authorization for a write |
| `queries.ts`             | Read SQL and shared supplier/dispatch conflict predicates                                                                |
| `policy.ts`              | Pure revision/state/evidence guards, action outcomes, manual transfer and rejection validation                           |
| `refund-actions.ts`      | Owner decision workflow; checked capture/conflicts before freezing pending refunds                                       |
| `refund-verification.ts` | Trusted external proof and final revalidation under fresh locks                                                          |
| `refund-store.ts`        | Locked request/order snapshots, verified capture and conflict reads, pending order fence                                 |
| `refund-ledger.ts`       | Request/order updates, immutable events, audit and notification outbox writes using the caller's client                  |
| `transaction.ts`         | One SQL client for BEGIN, work, COMMIT/ROLLBACK and release                                                              |
| `types.ts`               | Error identity, trusted verifier boundary and explicit mutation snapshot types                                           |

The read projection and conflict SQL retain their existing contracts, query scope
and redaction. This refactor introduces no schema migration or new supplier/refund
provider integration.

## Financial transaction boundaries

For review, rejection, reconciliation and evidence recording:

1. Normalize the evidence reference/hash at the facade.
2. Lock both the order and refund request. Validate revision and current states.
3. For pending/manual evidence, re-read the signed VND capture and purchase/delivery
   conflicts. A running job remains a conflict even if its lease has expired.
4. Set the order's pending fence and persist the request, events, audit and outbox
   on the same transaction/client. Manual evidence records `PENDING_CONFIRMATION`.
5. Commit and release the client before loading the response DTO.

Reconciliation records a durable observation and revision increment; its supplier
snapshot comes from the database. It does not perform a supplier lookup or replay
a purchase. The transaction maps a unique reference violation to the existing
`REFUND_REFERENCE_ALREADY_USED` error.

For `REFUNDED`:

1. Read a preflight snapshot and validate the captured VND amount/evidence.
2. Invoke the injected trusted bank/provider verifier without holding a transaction
   or order/refund row lock. Missing verification remains `REFUND_NOT_VERIFIED`.
3. Open a fresh transaction and lock the order/refund request again. Recheck revision,
   states, signed capture, amount, currency, immutable reference/hash and dispatch/
   supplier conflicts.
4. Persist the verified refund, order outcome, event, audit and outbox atomically.

All refund request updates now also include their expected revision in SQL and
require exactly one affected row. The final pending-to-refunded order update also
requires one row. A zero-row write rolls back with `REVISION_CONFLICT` or
`REFUND_OUTCOME_UNCERTAIN`, including any earlier writes in that transaction.
No financial write is automatically retried.

## Validation

Existing resolution and refund workflow tests cover signed captures, owner and
customer ownership gates, manual evidence, duplicate references, supplier/delivery
conflicts, concurrent Owners, verifier mismatches, capture changes during verification,
database guards and notification delivery.

`order-resolution-atomicity.test.ts` additionally uses isolated local PostgreSQL
schemas and injected database faults to verify:

- Audit and outbox failures roll back every action's states, evidence, revision,
  event history and notifications together.
- Zero-row request CAS and final order writes never commit a partial outcome.
- The verifier can acquire both row locks independently; a revision changed during
  external verification invalidates the proof. Provider failure leaves the ledger intact.

Run with the repository's test environment (`NODE_ENV=test`, `APP_ENV=test`, purchase
and payment runtime modes disabled). Fixtures intercept external HTTP. The focused
regression set is `order-resolution.test.ts`, `refund-workflow.test.ts`,
`order-resolution-atomicity.test.ts`, `fulfillment.test.ts` and
`cross-channel-order-flow.test.ts` in `apps/api/src`.
