# Issues and fixes

| ID | Finding | Root cause | Status |
| --- | --- | --- | --- |
| AUTH-01 | Remember checkbox has no effect on cookies | Preference not passed beyond local form state | Fixed; two cookie preferences verified in browser |
| AUTH-02 | Post-login redirect accepts arbitrary URL | Query passed to router.replace without local-path validation | Fixed; external redirect rejected in browser |
| AUTH-03 | Provider outage misclassified as denied access | All verifier errors collapsed to unauthenticated | Fixed; API isolated tests prove 503 vs 401/403 classification |
| AUTH-04 | Session/logout network failures hide authenticated state or claim logout success | Missing status checks and swallowed revoke failure | Fixed; browser TEST_ONLY outage/recovery and revocation regression tests |
| AUTH-05 | Aborted session probes linger and login has no network deadline | Probe cleanup does not abort; password grant unbounded | Fixed; explicit abort/deadlines and provider-outage classification; auth regression running |
| OVER-01 | Profit equals all revenue, cost always zero | Fabricated client mapping | Fixed with nullable snapshot estimates and clear cost basis; live schema path still pending |
| OVER-02 | Hardcoded integration and balance status | Static badges and arbitrary threshold | Fixed using actual health/balance policy; browser verified |
| OVER-03 | Recent-order drawer invents timeline/reference/success | Demo fallbacks in shared drawer | Removed; detail GET/error state and isolated DB browser tests pass |
| PROD-01 | Successful save leaves old title/version in UI | Mutation response DTO discarded | Fixed; repeated save + SQL/reload checks pass on isolated real stack |
| PROD-02 | Failed save shows success; conflict reload retains stale version | Parent catches rejection; selected row not reloaded | Fixed; real 409 and recovery verified with DB read-back |
| PROD-03 | Publish action confuses configured visibility and current sellability | Toggle derives intent from effective status | Fixed; actual publish flag and returned DTO; publish/unpublish SQL checks pass |
| PROD-04 | Missing supplier cost rendered as zero; margin suggestion can undershoot target | Null fallback and rounding down | Fixed in price preview and rows; typecheck passed |
| PROD-05 | Polling can restart after navigation; timeout asserted as failure | Timer cleanup cannot cancel inflight request | Abortable bounded polling; unknown completion remains unknown; live sync verification running |
| PRE-01 | Incomplete prior edit removed a required Clock import | Prior interrupted work | Repaired; Admin typecheck passed |
| ORD-01 | Amount sorting was applied only to the current page | UI sorted after server pagination; API lacked whitelisted sort | Fixed with SQL ORDER BY, contract validation, keyboard buttons and API regression |
| ORD-02 | Detail list used synthetic supplier/payment values | UI filled identifiers and statuses from public code or fixed strings | Fixed; detail GET maps only returned DTO/events and shows unknown values honestly |
| PAY-01 | Payment rows fabricated transaction refs, checksum/idempotency success and customer labels | Client mapping invented provider data | Fixed; nullable provider fields and real detail/event fetch |
| FUL-01 | Fulfillment amount was always zero and status was cast across incompatible enums | DTO did not include amount; UI treated purchase status as both purchase and delivery | Fixed; amount is unknown and purchase/delivery states are mapped separately |
| CUST-01 | Unknown live spend became 0 VND | Nullish fallback in client mapping | Fixed; null is preserved and rendered as unknown |
| SET-01 | Settings copy displayed an empty server marker and had no persistence | Stale implementation text and read-only API | Fixed for owner-only `sales_maintenance` PATCH, DB persistence, audit log and browser reload read-back |
| EXT-01 | Live payOS writes, Telegram processing, supplier purchase and settings persistence are not verified/implemented | External policy/provider and current API boundaries | Blocked external or not implemented; no live financial or supplier write was attempted |
| PAY-02 | Payment search filtered only the current page | Search existed only in client `useMemo` | Fixed with bounded `search` query through BFF, API and payment SQL; package regression added |
| CUST-02 | Customer rows had no detail action | Route only rendered aggregate rows | Fixed with authenticated customer detail drawer and recent-order read-back |

Other preceding-turn changes are pending their sequential route gate and must not be counted as verified fixes.
