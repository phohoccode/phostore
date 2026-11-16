# Wallet backend action plan

This plan follows the audit and intentionally leaves runtime code unchanged in this task.

## P0 — fix the contract boundary before UI redesign

| Item | Target files | Test/acceptance | Impact |
|---|---|---|---|
| Separate generic API envelope from CanBoSo snapshot domain data; unwrap exactly once | `packages/admin-server/src/index.ts`, `apps/api/src/canboso-routes.ts`, `apps/admin/src/lib/admin-data-provider.ts`, `apps/admin/src/app/admin/(protected)/wallet/page.tsx` | A successful CanBoSo response reaches the page as `{supplier_id,fetched_at,is_stale,error_code,data: wallet}`; no `data` double-unwrap; requestId preserved | Medium, contract boundary only |
| Add a typed CanBoSo snapshot DTO to admin-server/provider instead of `any` | `packages/contracts` (new type), `packages/admin-server/src/index.ts`, `apps/admin/src/lib/admin-data-provider.ts` | Typecheck rejects treating `SupplierWallet` as `SupplierReadSnapshot` | Low/medium |
| Make status badge explicit: configured/connection state separate from snapshot freshness/data state | `apps/admin/src/app/admin/(protected)/wallet/page.tsx`, shared status mapping | No “Hoạt động” when snapshot metadata is absent; no green state from `undefined` | Low |
| Fix zero-safe rendering for all optional CanBoSo balances | wallet page/formatter | `'0'` renders as zero for VND/USD/USDT/rate; missing/null renders `—` | Low |

## P1 — make the normalized read model durable and reviewable

| Item | Target files | Test/acceptance | Impact |
|---|---|---|---|
| Implement adapter from SumiStore and CanBoSo snapshots to the proposed view model | Admin read model/provider and UI adapter | Contract tests cover one VND asset, multi-asset CanBoSo, null, zero, stale, error | Medium |
| Preserve last successful data on refresh error while exposing `lastAttemptAt`, `errorCode`, and stale state | `packages/catalog/src/canboso-read.ts` and admin DTO if needed | 429/503 leaves prior data and marks stale; no snapshot returns explicit not-fetched | Medium |
| Define threshold capabilities per supplier/asset | contracts + settings/read model | SumiStore threshold remains VND-only; CanBoSo has no threshold until supplier policy is documented | Low |
| Redact CanBoSo query-key URLs in ingress/access logging | reverse proxy/runtime logging configuration | Redaction test or log inspection shows no key; no raw URL in error | Medium/security |

## P2 — operational and UX hardening

| Item | Target files | Test/acceptance | Impact |
|---|---|---|---|
| One query/cache owner for wallet page and 60-second polling | Admin wallet page/provider | Initial navigation and refresh do not duplicate GETs; foreground read fences background poll | Low |
| Add diagnostics for configured vs reachable vs auth-valid vs fresh | API/admin telemetry | Correlation IDs and safe codes only; no private requester/key values | Low |
| Decide whether supplier-reported `usdRate` is a supported display capability | contract evidence/docs + UI | Field hidden when absent; shown only with source/time when present | Product decision |
| Live verification, if authorized later, at most one GET per endpoint with redacted URL and no persistence of identity | runbook only | Mark result `LIVE_VERIFIED` with timestamp and account scope | Operational |

## Explicitly not required for this audit

- No migration is needed for the proposed UI model; existing `supplier_balance_snapshots` and `supplier_read_state` are sufficient for the first adapter.
- No purchase/payment or worker changes are needed to explain the wallet UI bug.
- No shared currency conversion or hardcoded CanBoSo threshold should be introduced.
- No `.env` edit, key rotation, deployment, or live POST is part of this plan.

## Acceptance criteria for P0 handoff

1. A CanBoSo success response has one explicit transport envelope and one explicit domain snapshot.
2. The UI displays the primary amount only from validated `snapshot.data.money`.
3. `fetched_at`, `updatedAt`, `is_stale`, and `error_code` remain visible and semantically distinct.
4. Missing/zero/decimal values render correctly without coercion.
5. Existing SumiStore `CatalogWalletDto` consumers remain backward compatible.
6. Tests cover configured/no snapshot, valid snapshot, zero, stale, 429, auth failure, malformed response, and concurrent refresh.

SAME_API_CONTRACT? NO — the supplier contracts differ in auth, precision, currency cardinality, and snapshot semantics.

CANBOSO_WALLET_EMPTY_ROOT_CAUSE: confirmed envelope collision in the AdminServer/BFF/page path; screenshot alone cannot prove a missing live snapshot or invalid key.

SAFE_SHARED_UI_MODEL: supplier-specific adapter into a nullable multi-asset `SupplierWalletViewModel` with separate connection, data, freshness, timestamps, errors, and capabilities.

READY_FOR_GEMINI_UI_DESIGN: YES — design can proceed; unresolved live account reachability and the supplier's authoritative semantics for optional VND/USD/USDT/rate fields must remain explicit.
