# Live remaining gaps

The local P17 V2 integration is healthy under isolated tests, but these gates remain open before any live release:

1. **Trusted refund verifier:** The default API wiring constructs `OrderResolutionService` without a `TrustedRefundVerifier`. Live `REFUNDED` must remain fail-closed with `REFUND_NOT_VERIFIED` until a bank/provider-backed verifier is independently configured and audited.
2. **Supplier lookup:** No official supplier GET/status contract has been verified. The system may show durable local `PURCHASED`, `RECONCILING` or `SUPPLIER_UNKNOWN` evidence, but cannot claim current supplier status, invent a successful lookup, or retry purchase automatically.
3. **Real refund capability:** No external refund or PayOS/bank refund proof was attempted. Customer requests remain requests; they do not move money.
4. **Live Admin smoke:** The browser run used a real local stack and test identity with isolated fixtures. Production browser smoke, deployment configuration, Supabase/Auth production session and production migration were not run.
5. **Telegram/ZIP delivery:** No private customer Telegram send was performed. Existing isolated delivery and ZIP tests pass, but historical intermittent P09 ten-worker `sends=0` evidence remains a separate operational risk.
6. **Migration/deployment:** No production database was changed. Apply and verify the additive P17 migration chain, including `0027_p17_refund_guards.sql`, in a controlled deployment process before release.
7. **Overdue operations:** `overdue=true` is a review queue signal. There is no automatic reminder transport, and no browser aged-fixture run was performed in P17C.

**Release decision: `NO-GO` until these capabilities have independent production-safe evidence.**
