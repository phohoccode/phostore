# Admin handoff and release gate

## Release status

**CONDITIONAL GO for Admin code.** Typecheck, lint, Admin tests and production build pass. Dashboard detail and wallet snapshot races are guarded without changing visual or backend behavior.

Production and browser readiness are separate gates: live Telegram/payment/provider behavior, real Admin login, browser console/network traces, production schema and VPS state were not touched or verified.

## Remaining risks

- Browser QA is pending a usable browser automation host and a non-production Admin session. Verify login → overview → orders/detail → refund/resolution drawer → products → categories → settings/health at desktop and mobile widths.
- Recheck request counts for initial page loads, filter changes, tab switches and drawer changes. Confirm old detail requests are aborted and stale responses do not alter the active drawer.
- On `/wallet`, verify that the initial read, manual retry and 60-second snapshot polling do not overlap, and that a delayed older response cannot replace a newer balance.
- On the resolution drawer, verify both reconcile and manual-refund panels still hash files/text locally and do not upload evidence files.
- Next.js reports that `outputFileTracingIgnores` moved to `experimental.outputFileTracingExcludes`; this is a pre-existing configuration warning and was not changed in this scoped fix.

## Rollback

Revert commit `HEAD` if needed. The only runtime change is isolated to dashboard order-detail request cancellation/sequence checks; no database, API route, secret or migration rollback is required.
