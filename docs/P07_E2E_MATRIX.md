# P07 E2E matrix

This matrix separates backend integration evidence from browser/provider evidence. `PASS` means the scenario was actually run in this workspace; `BLOCKED` means the missing handoff is explicit; `NOT RUN` means no claim is made.

| Scenario | Result | Evidence / blocker |
|---|---|---|
| Anonymous API admin routes | PASS | API tests and smoke expect 401 for catalog/payment/fulfillment/orders/customers/overview/settings |
| Spoofed role/subject headers | PASS | API auth tests deny them |
| Active admin membership | PASS local | Supabase verifier test checks verified subject + active OWNER/ADMIN |
| Verified non-admin membership | PASS local | API boundary returns 403 `admin_permission_denied` |
| Orders/customers/overview from PostgreSQL | PASS local | `admin-read.test.ts`, isolated schema, no hard-coded rows |
| Null balance/stale wallet | PASS local | catalog/admin repository tests preserve null/stale |
| Catalog PATCH version/audit | PASS local | API catalog test proves 200/version increment and 409 stale |
| Sync 202 and terminal polling | PASS local | API/SDK tests |
| Session encryption/TTL/revocation/rotation/CSRF | PASS unit | 8 admin-server session tests |
| Browser JS cannot read auth token | BLOCKED | current Gemini `sessionStorage` token path must be replaced |
| BFF path/method allowlist and server cookie | BLOCKED | current catch-all proxy accepts browser Authorization/arbitrary methods |
| Browser login/refresh/logout/CSRF | BLOCKED | no real Supabase SSR exchange or browser runner evidence |
| 505 local catalog via browser paging | BLOCKED | Gemini SSR wiring and operator approval pending |
| Real Partner GET | NOT RUN in P07 | P02 live-read consent/provider evidence is separate and redacted |
| Real payOS payment | BLOCKED/NO_GO | Telegram digital-goods QR policy and live flag remain blocked |
| Real supplier purchase | BLOCKED/NO_GO | partner idempotency/rights/reconciliation unverified; no POST performed |
| Real Telegram secret delivery | NOT RUN | only isolated intercepted TEST transport exists |
| Docker API/Bot/Worker/Admin production stack | BLOCKED | repository has Postgres-only `compose.yml`; application Dockerfiles are absent |

No browser or live-provider PASS may be inferred from TypeScript/build/mock-fixture results.
