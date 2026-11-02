# API uncertainties

| ID | Open question | Status | Gate |
|---|---|---|---|
| S1 | Does Partner `partner_ref` enforce idempotency? | UNVERIFIED | P02/P05 supplier confirmation |
| S2 | Can order history be queried by ref/order code? | UNVERIFIED | P02/P05 |
| S3 | Pagination envelope, limits and missing fields | UNVERIFIED | P02 contract fixtures |
| S4 | Rate limit, 429/5xx, stock and balance errors | UNVERIFIED | P02 |
| S5 | Order history delay and retention after timeout | UNVERIFIED | P05 |
| S6 | Resale rights and allowed product types | UNVERIFIED | P02 commercial gate |
| S7 | Exact white-label sanitization and supplier leak risk | Supplier claim only | P02 security review |
| P1 | Current Node SDK and exact create-link types | `@payos/node` 2.0.5 observed; pin and contract-test required | P01 |
| P2 | Signature canonicalization and webhook registration | Signature algorithm documented; operational contract TBD | P01 |
| P3 | Duplicate, late, cancelled and refunded payments | UNVERIFIED | P01/P04 |
| P4 | Limits and test environment account | No separate sandbox; real API test process/limits still need owner approval | P01/P04 |
| T1 | Stars invoice/pre-checkout/refund operations | Policy scope verified; implementation TBD | Stars phase |

Each item needs a source URL/version, captured date, secret-free fixture, contract test and named approver. Keep `UNVERIFIED` when the source does not answer it.
