# Browser QA matrix

All request paths below are redacted to endpoint/query shape; no tokens, UUIDs or buyer identifiers are retained in this report.

| Screen/action | Desktop | Mobile | Network/evidence |
|---|---:|---:|---|
| Login and session restore | PASS | PASS | real `/api/admin/auth/login` and session, 200 |
| Overview operational counts | PASS | PASS | health/stats requests, 200 |
| Products stock states/filter | PASS | PASS | products/stats/health, 200; zero/null/stale fixtures |
| Product sync capability failure | PASS | PASS | POST sync-runs, 503 shown as error, no success toast |
| Orders list/detail | PASS | PASS | orders/detail, 200 |
| Fulfillment RECONCILING filter/detail | PASS | PASS | `GET /fulfillment?status=RECONCILING`, 200 |
| Owner manual review | PASS | PASS | POST `{}`, 200, DB case/audit updated |
| Owner retry delivery | PASS | PASS | POST `{}`, 200, only DELIVERY job queued; PAID retained |
| Duplicate retry conflict | PASS | PASS | POST, 409, error toast; no false success |
| CSRF, malformed body, non-owner | PASS | PASS | 403/400/403 |
| API error/retry and idle loop | PASS | PASS | 503 then retry 200; zero requests during idle window |
| Mobile overflow/drawer | PASS | PASS | document width stayed within viewport |

No real supplier, payOS, refund or Telegram call occurred.
