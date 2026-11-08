# Remaining gaps and acceptance criteria

## P0/P1 blockers

- **P0 Supplier contract:** obtain an official Partner status endpoint and semantics (auth, correlation, terminal states, retention, idempotency/no-debit/reversal guarantees), then implement typed read-only lookup and tests. Acceptance: timeout/404/401/429/5xx/malformed/mismatch cases remain safe and no status path POSTs.
- **P0 Refund capability:** obtain merchant-approved independent payout/refund evidence and binding. Acceptance: real verifier proves original order, exact amount/currency, unique transaction, terminal settlement, freshness and non-reuse; mismatch/replay/race remains fail closed.
- **P1 Live E2E:** owner-approved, isolated production-like smoke for payment webhook, one supplier transaction, one private Telegram recipient and one refund evidence path, with zero secrets in artifacts. This was not run.

## P2 follow-up

- Run the separate Gemini/Admin browser matrix A01–A20 at desktop and mobile after the Antigravity UI run is completed; preserve the current UI and report browser evidence independently.
- Verify migration/deployment readiness against the real target, including worker readiness and P16/P16B/P08/P09 compatibility.
- Confirm platform/channel compliance for digital goods before any sale.
- Audit any historical `SUCCEEDED` job whose delivery parts are still PENDING or whose purchase attempt is absent. The concurrency fix prevents new cases; it does not silently replay old jobs. Acceptance requires reviewed evidence-driven repair with no second purchase/unknown resend.

## Explicit non-claims

No live money moved, no supplier goods were purchased, no bank refund was initiated or verified, no private customer Telegram message was sent, and no production database/config/deployment was changed. Local isolated PASS does not make P17D production GO.
