# P06 admin data mapping

The backend DTOs below are the only authoritative values that a future admin provider may render. Existing `apps/admin/**` mock fields are not live evidence and must not be silently filled with guessed data.

| Backend DTO | UI mapping | Null/unknown/error semantics | Disclosure boundary |
|---|---|---|---|
| `CatalogProductDto.salePriceVnd` | product price input/display | `null` means not configured; never convert to 0 | admin-only |
| `CatalogProductDto.supplierCostVnd` | cost/margin warning | nullable; never render to customer | admin-only |
| `availableStock` / `stockStatus` | stock badge | `null`/`UNKNOWN` means unknown, never unlimited; 0 means out of stock | admin-only |
| `effectiveSellable` / `warnings` | publish guard/status | only true means all current guards pass; UI cannot infer from `isPublished` alone | admin-only |
| `version` | hidden optimistic-concurrency field | PATCH must send the last read version; 409 requires refetch and operator decision | admin-only |
| `CatalogWalletDto.supplierBalanceVnd` | wallet amount | null means no validated balance, not 0; retain last-known timestamp only when supplied | admin-only |
| wallet `freshness` / `isLowBalance` | freshness badge/alert | `UNKNOWN` -> unavailable; `isLowBalance:null` -> unknown, not false | admin-only |
| wallet `recentTransactions` | empty history | always `[]` in current contract; do not create fake transactions | admin-only |
| `CatalogSyncRunDto` | sync progress | POST 202 is RUNNING; poll until terminal; failed run is not success/partial success | admin-only |
| catalog health `botHealth` | bot status | current backend returns UNKNOWN until a heartbeat contract exists | admin-only |
| `PaymentMetrics` | payment counters | mode is TEST; `paidAmountVnd` is not real revenue | admin-only, TEST label |
| `PaymentHealth` | connector state | `liveEnabled:false`, policy `PLATFORM_COMPLIANCE_BLOCKED`; no CONNECTED/live claim | admin-only, TEST label |
| `AdminPaymentDetail` | payment drawer/timeline | `purchaseBlocked:true`; no raw provider body/credential/Telegram ID | admin-only |
| `FulfillmentView.purchaseStatus` | purchase state | PAID payment does not imply purchased/delivered; map exact enum | admin-only, TEST label |
| fulfillment `safeReasonCode` | attention reason | null means no recorded case; do not localize unknown raw provider text | admin-only |
| `FulfillmentDetail.events` | safe timeline | hashes/reason codes only; no ciphertext, credentials, IV/tag, raw Telegram body | admin-only |
| `FulfillmentHealth` / `FulfillmentMetrics` | worker cards | mode `DISABLED`/`TEST` and persisted counts are not process liveness or live sales | admin-only, TEST label |

## Missing data by design

P07 now provides read-only customer/order/overview/settings endpoints; their exact nullable and TEST/LIVE semantics are in `P07_CONTRACT_READY.md`. No endpoint provides worker heartbeat, refund mutation or live provider connectivity. A UI must not turn missing data into zero, `ONLINE`, `CONNECTED`, `REFUNDED`, or a real revenue total.

All supplier IDs, costs, balance, raw account content, Telegram user IDs, payment references and encrypted material stay in authenticated admin-only projections where explicitly defined. Customer-facing P02/P03 DTOs continue to omit them.
