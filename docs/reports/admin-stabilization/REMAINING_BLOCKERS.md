# REMAINING BLOCKERS

Only external or intentionally unimplemented behavior is listed here.

1. **BLOCKED_EXTERNAL_CONFIGURATION:** authenticated browser E2E needs an operator-approved Admin account, running PostgreSQL/API/Admin and valid Supabase Auth configuration. Do not create credentials or bypass membership checks.
2. **BLOCKED_EXTERNAL_CONFIGURATION:** supplier catalog sync requires `SUMISTORE_PARTNER_API_KEY` and explicit `LIVE_READ_ONLY_CONSENT=true`; without them the API fails closed with `SUPPLIER_CONFIG_OR_CONSENT_MISSING`.
3. **TEST_ONLY/BLOCKED:** live payOS/Telegram commercial flows and supplier purchase POST are disabled by policy and were not executed.
4. **NOT_IMPLEMENTED:** Payments/Fulfillment text search is local to the loaded page because their backend contracts expose no text-search parameter. A full-dataset search requires a deliberate API contract change.
5. **NOT_IMPLEMENTED:** Settings is a read-only runtime projection; no PATCH/save contract exists.
6. **NOT_RUN:** visual/browser evidence, populated/empty/unavailable runtime scenarios and multi-tab tests require the operator run above.

No remaining repository P0/P1 defect was left unaddressed in the audited scope.
