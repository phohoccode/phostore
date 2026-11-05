# P01 decisions

1. The monorepo uses pnpm 10.34.5, Node 22.13.1 (LTS line, `.nvmrc` and engines), TypeScript strict and NodeNext modules. `apps/admin/**` remains outside Codex source ownership.
2. PostgreSQL is the durable queue and source of truth. Worker claims use `FOR UPDATE SKIP LOCKED`, lease token fencing, heartbeat and compare-and-set. No Redis/Kafka.
3. P01 defaults `PAYMENT_RUNTIME_MODE=disabled` and `PURCHASE_RUNTIME_MODE=disabled`; payOS writes, supplier POST, cancel and refund are disabled. Each write boundary checks its capability mode server-side.
4. Live supplier integration is read-only and opt-in: `LOCAL_DATABASE_URL`/`TEST_DATABASE_URL` guard database tests; `LIVE_READ_ONLY_CONSENT=true` is required for the SumiStore diagnostic. Missing/invalid keys are not a PASS.
5. Migration runner refuses `DATABASE_URL` and non-loopback hosts. It uses a PostgreSQL advisory lock and checks SHA-256 migration checksums.
6. SQL uses `payments`, `supplier_purchases`, and `worker_jobs`; P00 names `payment_transactions` and `supplier_purchase_intents` are mapped in the handoff. Schema constraints protect provider IDs, order code, partner_ref, Telegram update IDs, money and transitions.
7. RLS is enabled with no policies in P01, and public/anon/authenticated grants are revoked. Backend service role is the only intended operational path until explicit customer/admin policies are added.
8. `SUPPLIER_RECONCILING` is terminal for an uncertain purchase attempt until a later evidence-based reconciliation action; the worker never re-POSTs blindly.

9. P01 explicitly introduces a separate `apps/api` Fastify service. This supersedes P00's provisional Next.js webhook host; Gemini's Next.js UI stays independent. Health/readiness, auth denial and disabled transaction routes live in API. Pino logs route templates, request IDs and status only; no webhook body, query string or provider error text.
10. P01 package aliases: `packages/sumistore-client` becomes `packages/sumistore`; the payment adapter boundary lives in `packages/payos`; config/contracts/security are separate. No live order engine or Stars checkout is implemented. P00 table names `payment_transactions`, `supplier_purchase_intents`, `app_settings` become `payments`, `supplier_purchases`, `settings`. These are new local schema names, not a remote rename or migration of existing production data.
11. Runtime does not fall back to mock data. The supplier factory creates the real GET-only client after checking credentials, fixed origin and `LIVE_READ_ONLY_CONSENT=true`; otherwise it throws a safe configuration error. The payOS factory stays disabled until P04. P01's required mocks are explicitly instantiated in tests only. `INTEGRATION_MODE` is retained for compatibility and does not enable transactions or bypass consent. The live diagnostic additionally requires `--live-read-only`. Four real GET checks were performed as previously authorized; their JSON envelopes remain unverified.
12. The supplier diagnostic uses a fixed HTTPS origin, GET allowlist, redirect rejection, bounded response size and timeout. A 401 is an error, never integration PASS. payOS production writes and webhook verification remain disabled; the mock cannot accept a real provider webhook as authentic. No SDK dependency is needed until P04; `@payos/node` 2.0.5 was observed during P00, not installed as a functioning payment integration in P01.
13. Encryption requires a 32-byte base64 key, random 12-byte nonce, 16-byte tag, and a nonempty order/customer AAD. The key version is authenticated with the context. No generated key or real fulfillment was persisted.
14. TypeScript project references with `tsc -b` let a clean `pnpm -r typecheck` build dependency declarations without committing dist files. ESLint and Prettier target Codex-owned source only. Migration/seed commands accept only explicit loopback PostgreSQL URLs; they never fall back to `.env` DATABASE_URL. No `db push`, remote migration or reset command exists.
15. Worker runtime in P01 has zero business handlers. PURCHASE handlers are rejected. Expired purchase leases are quarantined for reconciliation, while delivery retries reuse their own job. Lease tokens prevent an old worker from completing a reclaimed job; no DB transaction spans supplier HTTP.

## Sources checked in P01

On 2026-11-02, payOS docs, Telegram Bot API, Telegram Stars policy and grammY deployment-types were reachable by HTTPS GET. SumiStore `https://sumistore.me/api/tele-guide` timed out twice in P01 and its current page is **UNVERIFIED** for this pass; P00 evidence and live read-only endpoint connectivity are recorded separately. Do not infer Partner idempotency, full schemas or resale rights from connectivity.

QR payOS for digital goods inside a Telegram bot remains `COMPLIANCE_BLOCKED`; the independent website VND channel and a possible later Stars adapter do not authorize routing users around Telegram policy.

16. SQL migration tests use a local Docker Postgres instance only. `supabase/seed.sql` is synthetic and can run with `migrate.ts --seed`; no remote push/reset is performed.
