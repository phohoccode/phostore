# P13 — Supplier wallet changelog

## What changed

| Area | Change | Reason |
|---|---|---|
| Supplier parser | Require the observed `PARTNER_BALANCE_OK` envelope and validate VND/safe integer balance | Prevent malformed/error envelopes from becoming a balance |
| Catalog sync | Add `refreshBalance(actor)` for a bounded manual GET-only check; reuse advisory lock, atomic snapshot and audit trail | The old button only read the DB and never triggered BALANCE sync |
| API | Add `POST /admin/supplier/wallet/refresh` | Expose a deliberate server-side refresh action |
| Admin BFF/server client | Forward the POST through existing HttpOnly session, Origin and CSRF protection; non-idempotent request is not retried | Preserve auth and prevent browser credential exposure |
| Admin UI | Refresh button calls the POST once, disables while pending, maps zero/fresh/stale/error states and keeps last verified amount on failure | Make `0` distinct from unknown and show truthful upstream errors |
| Tests | Added isolated API, parser, server-client, UI and browser fixture coverage | Prove zero, positive, malformed, auth, timeout, stale and concurrency behavior |

## Contract

`GET /api/admin/supplier/wallet` remains a snapshot read:

```json
{
  "data": {
    "supplierBalanceVnd": 0,
    "supplierBalanceCheckedAt": "<ISO timestamp>",
    "lowBalanceThresholdVnd": 100000,
    "isLowBalance": true,
    "freshness": "FRESH",
    "lastErrorCode": null,
    "recentTransactions": []
  },
  "requestId": "<uuid>"
}
```

`POST /api/admin/supplier/wallet/refresh` uses the same DTO after the server performs one authenticated supplier GET and commits a snapshot. It returns a safe non-2xx error for provider/config/validation failure and never returns a synthetic success.

## Configuration and schema

No ENV or migration was added. The runtime uses the existing `SUMISTORE_PARTNER_API_KEY`, fixed approved `SUMISTORE_BASE_URL=https://sumistore.me`, `LIVE_READ_ONLY_CONSENT=true`, `DATABASE_URL`, `SUPPLIER_LOW_BALANCE_THRESHOLD_VND` and existing catalog migrations. No purchase, payment or Telegram flow was changed.

## Changed files

- `packages/sumistore/src/schema.ts`, `fixtures.ts`, `schema.test.ts`: balance envelope and isolated parser fixtures/tests.
- `packages/catalog/src/sync.ts`: bounded manual balance refresh using the existing executor and database schema.
- `apps/api/src/catalog-routes.ts`, `supplier-wallet.test.ts`: authenticated refresh handler and isolated Postgres/transport integration tests.
- `packages/admin-server/src/index.ts`, `index.test.ts`: typed server-only POST and no-retry/auth checks.
- `apps/admin/src/app/api/admin/[...path]/route.ts`: existing protected mutation dispatch.
- `apps/admin/src/lib/admin-data-provider.ts`, `supplier-wallet.ts`, `admin-feedback.ts`: browser request, typed state mapping and short safe errors.
- `apps/admin/src/app/wallet/page.tsx`, `src/components/WalletBalanceCard.tsx`, `src/types/dashboard-view.ts`: loading suppression, session-ready snapshot load, honest nullable state, error visibility. The unsupported “enough for 5–10 orders” claim was replaced by neutral threshold text in the same layout.
- `apps/admin/__tests__/supplier-wallet.test.ts`, `tests/browser/supplier-wallet.mjs`: UI/provider tests and isolated browser scenarios. Browser fixtures intercept only this test's requests; normal runtime uses no fixtures.
- The three `docs/P13_SUPPLIER_WALLET_*.md` reports document findings, changes and verification.

## Operational behavior

- GET reads remain DB-only and do not trigger provider traffic on navigation or reload.
- A refresh holds the existing global catalog advisory lock; a competing sync/queued catalog job yields 409 `SYNC_ALREADY_RUNNING`. A BALANCE attempt in the preceding 10 seconds yields 429 `WALLET_REFRESH_RATE_LIMITED`, with no extra provider request. There is no client retry/poll loop.
- The refresh executor caps its signal at 20 seconds (or a lower existing catalog timeout), reusing the shared supplier timeout/throttle/circuit and configured bounded GET retry policy. The server-client POST timeout is 30 seconds; it is never retried. The live runtime observed had supplier retries set to zero.
- Provider failures use 502 with a safe `SUPPLIER_*` error; timeout/abort uses 504. Missing configuration uses 503. Upstream 401/403 is **not** forwarded as an expired Admin session.
- Valid old amount/time is retained on failure, with `STALE` plus the recorded error; an unverified wallet remains null/UNKNOWN with an error. `isLowBalance` remains nullable until an amount is known. No synthetic transaction history is created.
- No service process was killed. Active `pnpm` development processes served the change after workspace-library builds. Final `pnpm build` used the existing ignored `.next-qa` output directory to avoid overwriting the running development Admin; the project config was left unchanged.
