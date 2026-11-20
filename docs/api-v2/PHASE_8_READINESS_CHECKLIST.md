# Phase 8 — Readiness checklist

| Item                                 | Evidence                                     | Status       | Owner               | Next action                                |
| ------------------------------------ | -------------------------------------------- | ------------ | ------------------- | ------------------------------------------ |
| V1 source/routes/deploy unchanged    | `verify-v1-preserved.mjs`, V1 133/133        | PASS         | Engineering         | Preserve baseline                          |
| V2 build/reproducible image          | Dockerfile pinned Node/PNPM; image build     | PASS         | Engineering         | Repeat in staging                          |
| V2 health/readiness                  | HTTP/Docker smoke                            | PASS         | SRE                 | Add staging probe                          |
| V2 DB/RLS least privilege            | phase tests + permission gates               | PASS (local) | DBA                 | Review/provision staging roles             |
| V1↔V2 parity matrix                  | `PHASE_8_PARITY_MATRIX.md`                   | PARTIAL      | Product/Engineering | Approve intentional differences            |
| Admin/customer UI/BFF browser parity | No consumer cutover; no browser Network run  | NOT_RUN      | Frontend            | Run staging pilot only                     |
| Payment live ownership               | V1 remains owner; V2 live flag rejects       | BLOCKED      | Owner/Payments      | Approve separate handover plan             |
| Supplier POST ownership              | V1 worker owner; V2 outbox BLOCKED           | BLOCKED      | Owner/Fulfillment   | Define adapter/idempotency/unknown outcome |
| Telegram/Worker ownership            | V1 bot/worker only                           | BLOCKED      | Bot/Operations      | Define single-consumer cutover             |
| Production migration                 | SQL is manual/staging-only                   | BLOCKED      | DBA                 | Backup, expand/contract rehearsal          |
| Production proxy/VPS access          | No VPS action performed                      | NOT_RUN      | SRE                 | Obtain approved maintenance window         |
| Metrics/exporter/alerts              | Structured logs only; no V2 Prometheus route | PARTIAL      | SRE                 | Integrate approved metrics sink            |
| V2 security smoke                    | Unit/integration/security boundary tests     | PASS (local) | Security            | Repeat in staging                          |
| Comparative performance baseline     | No production load; V1/V2 benchmark not run  | NOT_RUN      | SRE                 | Run isolated staging benchmark             |
| Canary/rollback                      | `PHASE_8_CUTOVER_ROLLBACK.md`                | PASS (plan)  | Owner/SRE           | Approve Gate A                             |

## Decision

**PHASE 8 NOT READY FOR CONTROLLED CUTOVER.** Local build/security/regression gates pass, but live ownership, production migration/proxy access, browser parity, metrics integration and comparative performance remain blocked or not run. No production action was taken.
