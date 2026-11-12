# Refund QA Results

## Automated checks

- Focused API refund tests cover signed capture requirements, customer ownership, review/pending transitions, trusted-verifier mismatch/success, revision races, delivery conflict and direct database guards.
- `apps/api/src/refund-workflow.test.ts`: 5/5 refund contract tests pass, including ambiguous supplier reconciliation, complete manual evidence, rejection reason, migration repeatability, frozen evidence and cross-order duplicate-reference race.
- New contract paths are typechecked through the API, Admin Server and Admin BFF. The migration is forward-only (`0037_refund_evidence_contract.sql`) and adds evidence/rejection fields, duplicate-reference protection and immutability guards.
- Notification tests cover deduplication and owner-bound status messages, including verified refund wording.
- Full isolated workspace regression: **PASS** — API 73, Admin 27, Admin Server 16, Fulfillment 45, Worker 50, Bot 71, Payments 59, Customer 12, Catalog 26, Database 19 (all reported `# fail 0`).
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check`: **PASS**.
- Real browser against Next BFF/Fastify/isolated PostgreSQL: **PASS 4/4** at desktop and mobile. Evidence: [`refund-workflow-isolated/evidence.json`](../../.qa-artifacts/sequential-route-qa/refund-workflow-isolated/evidence.json). The browser test asserts session access, reconciliation form, one persisted audit event, CSRF/Origin rejection and mobile rendering. External payout/supplier/Telegram transports were not called.

## Acceptance matrix

| Scenario | Expected result | Evidence |
|---|---|---|
| PAID + RECONCILING + REVIEW | Refund terminal action disabled; `nextStep=RECONCILE_SUPPLIER` | Service eligibility and supplier guard |
| Failed/no fulfillment + exact manual evidence | `PENDING_CONFIRMATION`; never `REFUNDED` | Manual action validation and DB constraint |
| Missing/incorrect manual fields | 422 `REFUND_MANUAL_EVIDENCE_REQUIRED` | API schema/service validation |
| Reject without reason | 422 `REFUND_REASON_REQUIRED` | API schema |
| Duplicate reference or stale revision | 409 safe failure | Unique index/CAS |
| Provider verifier absent | 422 `REFUND_PROVIDER_UNVERIFIED`/`REFUND_NOT_VERIFIED` | Default runtime wiring |
| Active delivery or ambiguous supplier | 409 safe failure | Order lock and conflict checks |

| Non-Owner reads/writes | Capability matrix disabled / 403 `OWNER_REQUIRED` | API role projection and browser BFF check |
| Verified `REFUNDED` notification | One outbox event, one owner delivery, no duplicate | Recovery consumer regression |

## Release verdict

**CONDITIONAL GO for isolated/local workflow; NO-GO for live payout.** A real refund verifier, official supplier status contract and approved live end-to-end smoke are still required. No claim is made that money moved or that a supplier/bank state was observed.
