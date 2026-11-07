# P17 implementation status: LOCAL IMPLEMENTATION COMPLETE / LIVE NO-GO

The local backend, database guards, Bot/Admin contracts, test isolation and regression evidence are complete. This remains a NO-GO for live release because official supplier status, refund verification and live end-to-end behavior are not verified. Do not deploy this worktree or treat external supplier/refund behavior as verified.

Implemented: initial additive migration, owned status/request operations with verified-capture checks, Owner review/pending/verified-refund routes with revision CAS, audit/timeline, Bot callbacks, P10 projection, and P16B event handling. PostgreSQL first-install/repeated-migration, read-only checks, ownership denial, cross-entry race, lease fencing, revision conflict, trusted-verifier mismatch/success, API auth and unverified-refund rejection pass in the P17 tests.

Verified checkpoint updates: customer/API request creation shares the signed-capture helper. P10 authenticated read projection now exposes resolution/refund state and server amount, with an isolated session test. Owner transitions are validated before writes; pending confirmation requires evidence metadata and cannot be rejected/reset. A configured `TrustedRefundVerifier` is called outside SQL and its result is rechecked under a fresh row lock; the default API wiring supplies none. Detail includes captured payment fields, redacted supplier/notice data, stock freshness, safe delivery-retry capability, and a read-only 24-hour SLA signal. Dispatch lease fencing and concurrent Owner CAS are covered. Persistent local migration is now at `0027`; the runner preserves the historical `0026` checksum after schema verification. Root `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass.

Live release gates remaining:
- No official supplier GET/status contract is verified, so status lookup remains durable DB evidence plus `SUPPLIER_LOOKUP_UNSUPPORTED`; no invented endpoint or purchase retry is allowed.
- No provider/bank verifier is wired into the default runtime, so the live API continues to return `REFUND_NOT_VERIFIED` for `REFUNDED`.
- PayOS refund capability, real supplier lookup, real refund, real customer Telegram send, live E2E and browser Admin P17 are NOT_RUN/UNVERIFIED.
- SLA tracking is an explicit `overdue=true` Owner review queue; no automatic reminder transport exists.
- These external dependencies are release gates rather than simulated behavior.

No production migration, external refund, supplier purchase or real customer notification was executed for P17. The latest isolated full regression passed; live limitations remain explicit above.

Latest validation after the focused changes: root `pnpm test` now establishes the documented safe flags itself and passes 319 tests; `pnpm typecheck`, `pnpm lint`, and `pnpm build` also pass. This confirms local implementation health; it does not convert the live NOT_RUN items into GO.
