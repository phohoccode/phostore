# Purchase and fulfillment recovery runbook

Use this runbook for an already-paid order that is not fully delivered. It is deliberately fail-closed: a timeout or unknown result is evidence for reconciliation, never permission to buy again.

## Identify an order safely

1. Use the Admin order public code or UUID and the request/correlation ID from structured logs.
2. Query `orders`, the active payment intent/payment, `supplier_purchases`, `purchase_attempts`, `fulfillments`, `fulfillment_delivery_parts`, `delivery_attempts`, `worker_jobs` and `reconciliation_cases` in a read-only transaction.
3. Confirm the immutable owner snapshot matches the customer Telegram ID. Never accept a recipient override from a callback, query string or operator message.
4. Do not print `ciphertext`, supplier response bodies, keys, tokens, cookies, API IDs or credentials. Use counts, hashes, status, SQLSTATE and redacted references only.

## Decision table

| State                                                                           | Safe action                                                                                                                                       |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PAID` + `PURCHASING`/expired lease                                             | Let `engine.recover()` move it to `RECONCILING`; do not requeue PURCHASE.                                                                         |
| `RECONCILING` + encrypted evidence                                              | Preview `reconcilePurchaseEvidence(orderId, actor, true)`. It must report `supplierPosts: 0`; execute only with explicit order-specific approval. |
| `PURCHASED` + `DELIVERY_FAILED` + pending parts and no `SENDING/SEND_UNKNOWN`   | Owner-only `retryDelivery`; this queues delivery only and never purchases again.                                                                  |
| `DELIVERY_UNCERTAIN` / `SEND_UNKNOWN`                                           | Verify Telegram message ID and recipient manually. Do not blind resend.                                                                           |
| Payment not verified, refund pending/refunded, owner mismatch, schema not ready | Stop and keep the case open.                                                                                                                      |

## Evidence recovery

1. Verify signed payment receipt, VND amount, immutable SKU/quantity/cost/title, `payment_state=PAID`, `refund_state=NONE`, and original owner.
2. Verify `evidence_key_version` exists in the worker keyring. The worker may read a retained old key and writes the new fulfillment with the current key.
3. Preview. The preview must validate the internal `CANONICAL_V1` escrow marker or the original provider envelope and pass the delivery planner.
4. Record an actor string that identifies the exact order and approval. Execute once with `dryRun=false`.
5. Confirm one fulfillment, one DELIVERY job, unchanged supplier attempt count, `supplierPosts=0`, and no payment mutation.

## DB/payOS/supplier/Telegram diagnostics

- `42703`, `42P01`, `42883`: stop. Run the read-only audit script and compare the migration ledger/checksums; apply forward migrations only through the approved deployment procedure.
- payOS `231`, timeout or `CREATE_UNKNOWN`: reuse the same payment intent and reconciliation lease. Do not create a new charge while ownership/result is ambiguous.
- Supplier `AMBIGUOUS`, `SUPPLIER_CIRCUIT_OPEN`, `SUPPLIER_RESPONSE_TOO_LARGE`, partial or conflicting payload: preserve encrypted evidence, open reconciliation, and never POST again automatically.
- Telegram `429`: bounded retry only before a confirmed send and only for the same pending part. `403`, missing user, timeout or `SEND_UNKNOWN` requires review.

## Approved smoke test gate

Before any live smoke, obtain explicit approval naming the environment, SKU, quantity, maximum amount, original private Telegram user, payOS callback path and supplier budget. Use one payment, one supplier POST, and one private delivery; compare only redacted status/reference/message ID with final DB state. Stop on any unknown outcome. This audit did not run that smoke test.

## Append-only rollout and rollback plan

This is a plan, not authorization to change production. The configured production DB inspected in this audit is at 0031; local persistent DB is at 0033. The presence of a SQL file or a pasted SQL Editor command is not proof the Bot runtime uses the migrated database.

1. From the actual Bot/API/worker environment, run `scripts/purchase-audit-read-only.mts` with the intended env file. Compare target fingerprint, migration ledger and required columns. Inspect role execution/table privileges and pgcrypto schema without printing DSN/secrets. Current recorded fingerprints: local `7af604505c3e96ba`, production config `41d18091a392ff88`.
2. Confirm encrypted-data backup and referenced keyring versions are recoverable. Capture row counts/status aggregates, ledger checksums and function definition through restricted operator channels; do not copy plaintext goods into tickets.
3. During an approved controlled maintenance window, drain workers with no external side effect in flight and block new checkout through existing controls. Keep webhook ingress/durable inbox available as appropriate for the deployment plan; never discard receipts. Apply missing 0032–0035 in order, then 0036 using the normal migration mechanism and correct application schema. Do not rewrite 0034/0035 or run the isolated-test helper against production.
4. 0036 runs in its own transaction with 3s lock timeout and 30s statement timeout. On failure its transaction rolls back; inspect safe SQLSTATE and roll forward after resolving extension/schema/role access. It preserves SECURITY INVOKER and existing grants; PUBLIC execute remains revoked. Verify intended runtime role can execute the function and access authority/payment tables, with USAGE on the extension schema. Do not grant broad privileges as a shortcut.
5. Verify required columns, signed receipt readiness, Admin orders/overview/fulfillment health, encryption-key validation and worker heartbeat. Test allocation and rollback only within an explicitly approved DB verification transaction; the audit itself did not call allocator on persistent DB. Confirm live allocator uses extension-schema resolution and remains in JS-safe/payOS domain.
6. Deploy rebuilt artifacts from the same reviewed revision through the approved procedure. Confirm all workers retain the same referenced old encryption keys; mixed-version workers need shared retained keys for fingerprint fencing. Keep maintenance until the authorized smoke order is fully verified.

If rollout fails, keep sales paused and preserve inbox/leases/evidence. Prefer a new forward migration or redeploy a compatible prior application artifact. Do not drop new columns, delete orders, reset codes, edit payment states or restore an older database over new receipts. A function-only revert must be a separately reviewed append-only migration using the captured definition, with explicit extension search-path handling; blindly restoring 0034 reintroduces `42883`. After any rollback/rollforward, rerun read-only probes and reconcile in-flight cases before reopening sales.

## Smoke acceptance checklist

- Confirm displayed price × quantity equals immutable order total, QR and signed webhook VND amount; one payment intent/capture and stable supplier reference.
- Verify each confirmed format against source count and exact protected payload in the original private Telegram chat. Do not include the payload in audit logs/screenshots.
- Confirm encrypted bundle and SENT message IDs exist; all parts SENT precedes DELIVERED. Verify history is owner-only and retry/restart does not purchase again.
- Check orders/overview/fulfillment endpoints once per step; no repeated refresh loop. Observe structured SQLSTATE/provider codes and bounded retry counts.
- On ambiguity, stop, retain the case and use the decision table. Do not refund or repeat payment/supplier purchase without a separately supported approved workflow.

## Retention and key rotation

Current encrypted evidence and fulfillments have **no automated TTL/purge**. This audit did not invent or deploy deletion rules. Restrict DB access and key files; keep every referenced old key until an approved retention/backfill plan has been verified. Recovery may decrypt a retained version but writes using the current version, and checks entitlement fingerprints across all retained keys. Losing a required key is a readiness failure, not permission to overwrite ciphertext or drop history.
