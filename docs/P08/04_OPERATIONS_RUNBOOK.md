# P08 operations runbook

Safe local development keeps `DATABASE_URL` unchanged and overrides live modes in the current PowerShell session:

```powershell
$env:PURCHASE_RUNTIME_MODE='disabled'
$env:PAYMENT_RUNTIME_MODE='disabled'
$env:BOT_POLLING_ENABLED='false'
$env:LIVE_READ_ONLY_CONSENT='false'
pnpm dev
```

This runs no fulfillment consumer. Use the isolated worker/fulfillment tests for the full signed-payment chain. TEST mode is not a production mock fallback. The repository `.env` currently requests live purchase; do not start the ordinary live worker during an audit or without a controlled transaction window.

Production uses the existing `DATABASE_URL`/`APP_ENV` target guard, `PURCHASE_RUNTIME_MODE=live`, `LIVE_READ_ONLY_CONSENT=true` for the shared supplier client, `SUMISTORE_PARTNER_API_KEY`, `TELEGRAM_BOT_TOKEN`, `FULFILLMENT_ENCRYPTION_KEY_BASE64` (32-byte base64), `FULFILLMENT_ENCRYPTION_KEY_VERSION`, and worker lease/heartbeat settings (defaults 60/15 seconds). Do not print values. Apply migrations 0018 and 0019 using the established local or production migration procedure; `pnpm db:migrate` is the local guarded command. Startup validates schema, secret presence/format and encryption key versions without external calls. It fails closed if old LIVE evidence or fulfillment needs a different key version. Preserve the original keys; rotation requires reviewed re-encryption, including pending evidence.

Before activation, inspect these counts using a read-only backend DB session:

```sql
SELECT payment_state,purchase_state,fulfillment_state,count(*) FROM orders
GROUP BY payment_state,purchase_state,fulfillment_state;
SELECT kind,state,count(*) FROM worker_jobs
WHERE kind IN ('PURCHASE','DELIVERY') GROUP BY kind,state;
SELECT cutover_at,worker_ready_until FROM fulfillment_runtime_control;
```

`pnpm dev:worker` starts the registered handlers. The scheduler/catalog GETs share supplier auth/throttle/circuit state; a catalog GET failure can open the shared circuit. `worker_ready_until` is refreshed before each worker poll and expires after twice the lease. It indicates recent worker capability, not a successful external transaction. One process handles one job at a time; additional processes use durable SKIP LOCKED claims.

API paths are `GET /admin/fulfillment/health`, `/admin/fulfillment/metrics` and `/admin/fulfillment/reconciliation`. The admin browser BFF adds `/api`, so those become `/api/admin/...` in the browser. Monitor queue depth, oldest pending seconds, retry attempts, unknown purchase, undelivered and failed job counts. `PAID` does not mean purchased or delivered.

All non-confirmed LIVE supplier responses, including stock/balance/auth/429/500/202/partial results, enter RECONCILING with sanitized reason codes. There is no automatic POST retry or polling because Partner no-debit/idempotency/lookup semantics are unverified. Preserve the stable partner reference and encrypted evidence; obtain supplier-side evidence before any manual recovery. Never infer failure from an empty or incomplete supplier history. A failed DB commit after supplier success also requires review; the encrypted attempt evidence is available when its earlier commit succeeded.

Telegram 429 retries confirmed non-delivery at most three times per part, with a validated 1–300-second Retry-After and small jitter. Other known non-sends stop in DELIVERY_FAILED. After the user unblocks the bot or the sender configuration is repaired, an authenticated owner can `POST /admin/fulfillment/:id/retry-delivery` with no body. This queues only remaining PENDING parts, never SENT/SENDING/SEND_UNKNOWN, and writes an audit record. `POST /admin/fulfillment/:id/manual-review` pauses queued work; it rejects a RUNNING job. Neither action accepts recipient overrides or purchase retries. The operator must handle retries through the approved authenticated API; no UI redesign was added.

Timeout, lost lease or lost Telegram acknowledgement enters SEND_UNKNOWN/DELIVERY_UNCERTAIN. Do not reset it or blindly resend. Telegram has no lookup by local dedupe marker. A missing message ID cannot prove non-delivery; investigate with the original purchaser and operator records. Encrypted fulfillment remains stored and no admin credential reveal endpoint is provided.

Historical orders created before migration cutover are excluded automatically. Starting the worker can process post-cutover verified PAID orders; do not treat cutover as per-transaction approval. For each approved old order, stop workers, verify signed payment and absence of a previous supplier side effect, record owner identity/reason in `fulfillment_backlog_authorizations`, then restart only within the approved window. Do not delete dedupe keys, supplier purchases, attempts or evidence to force replay. Removing backlog authorization does not undo a dispatched purchase or an existing delivery.

For an already-dispatched order whose stored raw response is now recognized, use the explicit backend method `runtime.engine.reconcilePurchaseEvidence(orderId, actor)` first. The default is preview; it validates payment provenance, matching snapshots/owner, one dispatched attempt, absence of delivery and encrypted evidence integrity. It returns sanitized counts only. Preview can be run with `globalThis.fetch` disabled to prove no external calls. It does not repair malformed/partial evidence or perform supplier lookup. It is not an HTTP/admin reveal endpoint or automatic worker recovery.

Deploying a broader product parser affects future normal purchases; it does not automatically replay existing RECONCILING orders. After the mixed-format fix, both `SS8371C79EC9C53143` and `SS8654586C1CBFBB8B` were previewed, explicitly approved by the owner, recovered and delivered once (message IDs 132/133). Do not replay these orders or buy them again; retain the encrypted supplier results. For other orders, obtain approval for the exact recovery before execution. See `07_PRODUCT_FORMAT_NORMALIZATION.md`.

After transaction-specific owner approval, `reconcilePurchaseEvidence(orderId, actor, false)` atomically recovers encrypted fulfillment and creates the delivery outbox without a new purchase. With an active worker, this can immediately send the original account to its stored private Telegram recipient. Never accept a recipient override. Record approval, then inspect delivery state and positive message ID after execution; stop on SEND_UNKNOWN. Do not reset/requeue PURCHASE. The completed approved recovery for existing order `SSC06305BD4FE32382` is documented in `06_JSON_DELIVERY_INCIDENT.md`; it must not be replayed.

A fresh purchase-to-delivery live smoke is **NOT_RUN** until the owner provides the environment, original private Telegram ID, supplier SKU, unit price, qty=1, maximum total cost, payment mode, supplier balance, callback endpoint and explicit approval for that transaction. Then use one verified payment, one supplier POST, one private delivery, and compare redacted supplier receipt/message ID with final DB state. Stop on any unknown outcome. The JSON incident used an existing supplier success: diagnosis initiated no external transaction; subsequent explicit owner approval authorized one real file delivery. That delivery is verified (message ID 123), with zero new supplier POSTs and no payment changes.

Rollback means stop the worker, set PURCHASE_RUNTIME_MODE=disabled and restore the prior code while retaining forward migrations and encrypted records. Back up required keys with restricted access. Do not drop new tables, rewrite historical rows, reset payment states or initiate refunds as part of rollback. Expired heartbeat will remove live-capability reporting. The unrelated payment maintenance regression and unchanged workspace formatting issues are recorded in the QA matrix.
