# P02.1 normalization diff

P02 was already committed and stable at 95b88bd. This patch tightens the existing client/schema/normalizer; it does not create another supplier abstraction.

| Before P02 | After P02.1 | Reason |
|---|---|---|
| productType was a closed Zod enum and rejected future values. | Raw schema accepts bounded strings; normalized metadata records purchaseSupported=false for unknown values. | Forward compatibility without enabling unknown purchases. |
| Product image was copied as raw metadata. | Relative/absolute supplier-host HTTPS paths are normalized; data/javascript/protocol-relative/traversal paths are dropped. | Prevent unsafe rendering and SSRF-like metadata. |
| Wallet kept only active balance. | Keeps balanceVnd, balanceUsd, usdtBalance, usdRate as exact strings where present; requester is discarded. | No implicit conversion or buyer PII exposure. |
| Products/orders over-constrained currency, product ID and order response values. | Raw boundary follows documented string/nullable shapes; DB-compatible product IDs and supported storage currencies fail closed during normalization. | Do not turn examples into undocumented required constraints. |
| GET non-2xx responses mostly became UNAVAILABLE. | 400/401/403/404/409/429/503 map to distinct safe errors, with bounded documented code and retryability. | Correct reconciliation and operator diagnostics. |
| Exact order lookup rejected surrounding whitespace and empty results as schema errors. | Trims input, sends exact orderCode, and maps an empty exact result to NOT_FOUND. | Matches documented exact case-insensitive lookup. |
| Purchase response exposed only a few status fields. | Adds raw product type, accepted/pending distinction, payment summary, slot metadata and encrypted handoff metadata; never credentials. | P03 needs an explicit delivery boundary. |

## Compatibility and DB

No SumiStore public response, catalog sale price, image override, order snapshot, worker route or migration semantics were changed. supplier_offers remains disabled for CanBoSo. No raw response or credential is stored. The P02.1 fixture is under packages/sumistore/test/fixtures, never imported by runtime code.

No migration is needed: wallet components and product support metadata fit the existing normalized JSON cache/offer metadata. P02's numeric(38,18) storage limit is a local bound, not a vendor precision guarantee. Missing/null/fractional inventory cannot create a positive integer stock count. Decimal VND wallet values are preserved; only the legacy integer balance projection declines them.

Changed implementation files: canboso.schema.ts (raw validators and mapping), canboso.client.ts (bounded error parsing, exact lookup and validation before success logging), canboso.errors.ts (safe code/retryability), canboso.contract.ts/types.ts (mock outcome), and core/supplier.contracts.ts (optional wallet components). Existing registry, API authz and DB projection remain in use. Tests and docs add a new verification file, a redacted fixture and the P02.1 public snapshot.
