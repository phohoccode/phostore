# Roadmap P00-P07

| Phase | Deliverable | Exit criteria | Dependency |
|---|---|---|---|
| P00 | Discovery, PRD, architecture, ERD, state, risks | Consistent docs, compliance gate, no live transaction | None |
| P01 | pnpm workspace, config, migrations, logging, mocks | Typecheck/lint/build, disposable DB, secret scan and live read-only config | P00 |
| P02 | Partner client, catalog/balance sync, pricing | Live GET verification, response contract capture and approved products | S1-S7 |
| P03 | Bot UX, customer links, website catalog shell | Ownership/security tests, no payment confirmation | P01/P02 |
| P04 | payOS website adapter, signed webhook, reconciliation; optional Stars decision | Live payOS integration under the phase gate; do not create a payment until credentials, merchant account, amount limits and operator approval are recorded; compliance review | P1-P4 |
| P05 | Purchase/delivery/reconciliation workers and encryption | Crash/timeout/concurrency tests and runbook | S1/S2/S5/S6 |
| P06 | Admin dashboard and reports | RLS, audit, public/private separation and alerts | P02-P05 |
| P07 | Integration, security, Docker, deployment gate | No critical findings, recovery drill, explicit go-live approval | All |

P00 was completed before the separately requested P01. Stop after P01; P02 is not started automatically.

## P01 execution status (2026-11-02)

Foundation implementation is complete in Codex-owned areas: workspace/config/contracts/security, API/Bot/Worker boundaries, database migrations and queue, supplier/payOS boundaries, tests, and handoff docs. `apps/admin/**` remains Gemini-owned. No payment, supplier purchase, cancel, refund, Telegram webhook registration, or production write was executed.
