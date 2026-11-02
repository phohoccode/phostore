# P00 test plan

P00 defines a live integration test plan. With .env supplied, run only read-only GET checks for supplier catalog/categories/balance/history and provider metadata. Do not create a payment, purchase supplier stock, cancel a link or refund in P00. payOS has no separate sandbox; any write call belongs to its phase gate.

| Scenario | Expected result |
|---|---|
| Duplicate payOS webhook | Second valid event is a no-op; one payment and one job. |
| Duplicate Telegram update | Update dedupe; no duplicate action. |
| Two workers same order | One lease wins; one purchase intent/POST. |
| Supplier timeout after debit | `SUPPLIER_RECONCILING`; no blind POST or auto-refund. |
| Crash before POST | Expired lease resumes safely. |
| Crash after POST before response | Reconciliation with same partner_ref. |
| Bad signature, amount or order code | Reject/quarantine; never `PAID`. |
| Expired link or late payment | Exception/manual policy; no unverified fulfillment. |
| Telegram delivery failure | Delivery retry only; purchase count unchanged. |
| User A reads User B | Denied; no ciphertext/metadata leak. |
| Catalog sync | Cost/stock update; admin sale price unchanged. |
| Secrets in logs/client | Redaction and client-bundle scan pass. |
| Low balance or high cost | Sell disabled/rejected per setting with audit. |

Add state transition unit tests, money/quantity property tests, live provider integration checks, Postgres concurrency and RLS tests, redacted live webhook verification checks, typecheck/lint/build and security scans.
