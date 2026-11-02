# API uncertainties

| ID | Open question | Status | Gate |
|---|---|---|---|
| S1 | Does Partner `partner_ref` enforce idempotency? | UNVERIFIED | P02/P05 supplier confirmation |
| S2 | Can order history be queried by ref/order code? | UNVERIFIED | P02/P05 |
| S3 | Pagination envelope, limits and missing fields | P02 observed schemas and 6-page live sync verified; long-term ordering/filter guarantees UNVERIFIED | P02_API_SCHEMA_AUDIT.md |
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

## P01 evidence and remaining gates

- Live opt-in GETs to products/categories/balance/orders returned HTTP-success JSON on 2026-11-02. Diagnostics emitted count=null because the envelope has not been contracted; no financial balances or account data were printed. This is connectivity evidence only.
- The SumiStore guide timed out on P01 revalidation; its current page is UNVERIFIED. P00's published Partner endpoints and auth are the provisional read-only boundary, with no purchase behavior inferred.
- P01 default tests now use mock transports as explicitly required by the P01 brief; real API checks are separate and opt-in. payOS has no sandbox and no production payment was tested.
- P03/P04 must define how payment exceptions map to the baseline AdminOrder union. P06 must decide whether grossProfitVnd can be signed when losses occur. No field name is changed in P01.

## P02 evidence

- Partner GET schema was captured and redacted in `docs/P02_API_SCHEMA_AUDIT.md`; observed products/detail/categories/balance were validated by Zod and persisted through a live local sync. Partner header remained `X-Partner-API-Key`; Tele API's `X-Tele-API-ID`/HMAC section is a separate surface.
- `page`, `limit`, `search`, `category_id`, and `in_stock_only=1` are encoded. Stable totals are enforced within one scan; long-term ordering/ID guarantees, rate quotas, error envelope details, and filter semantics remain UNVERIFIED.
- No live POST, payment, cancellation, refund, Telegram message, or supplier order history import was performed. P02 leaves S1/S2/S4/S5/S6/S7 open for later review.
