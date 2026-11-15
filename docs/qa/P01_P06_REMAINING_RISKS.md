# P01–P06 remaining risks

1. **Release gate:** Full `pnpm test` is NO-GO until the API test environment is isolated. The observed failures are fixture guards, not evidence that payment/fulfillment logic is safe in a production-like run.
2. **Browser gate:** Run Playwright/browser scripts against the local stack with Network and Console capture, including mobile viewport, slow network, rapid tab/filter changes and auth boundaries. CUA was unavailable in this session.
3. **Readiness cancellation:** Extend `checkDatabase` with an optional abort signal and ensure custom implementations cancel DB/network work when the readiness deadline expires.
4. **Database drift:** Run the repository's read-only migration/readiness audit against an explicitly approved local/staging target. Do not apply or reset production migrations.
5. **Live integrations:** payOS webhooks, supplier purchase outcomes and Telegram delivery remain untested live by design. Keep live capabilities disabled until isolated evidence and operator approval exist.
6. **UI changes outside this batch:** Review the separate uncommitted UI/script changes before merging; this audit preserved them and therefore cannot certify their visual equivalence.

## Release conclusion

**CONDITIONAL GO for the audited code changes; NO-GO for production release.** The CSRF gap is fixed and targeted admin checks/build pass. Production GO is blocked by the full-suite isolation failures, missing browser evidence, unverified migration drift and untested live integrations.

