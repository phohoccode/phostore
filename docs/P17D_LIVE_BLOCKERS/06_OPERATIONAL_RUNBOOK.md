# Operational runbook (safe until live gates are approved)

## Before deployment

1. Use exactly one `DATABASE_URL`; verify `pnpm db:where` and schema version `0027` in the target environment. Apply forward migrations through the deployment process only; never rewrite `0026`/`0027` or reset a shared database.
2. Configure the encryption key version required by existing LIVE fulfillments, payment webhook secrets, Admin auth and CSRF/origin policy. Keep `PURCHASE_RUNTIME_MODE=disabled` until an owner-approved controlled window.
3. Confirm worker capability/ready lease, P16 stock freshness, P16B recovery consumer, P08/P09 delivery gates and platform compliance metadata. Root `pnpm dev` starts Worker and must not be used for a smoke test.

## Supplier unknown purchase

Keep the order `RECONCILING` and `SUPPLIER_LOOKUP_UNSUPPORTED`. Do not POST again. Request from SumiStore a redacted record containing product ID, quantity, partner reference, order code, final status/time and debit outcome; verify it against the local immutable snapshot; record a hashed reference and actor in the reconciliation case. Only a reviewed, documented contract may change this path.

## Refund

Keep `REFUND_PENDING_CONFIRMATION` until an independent provider/bank record is available. Never treat a screenshot or Owner-entered hash as proof. A verifier must bind order, exact VND amount, original capture, unique refund transaction, terminal settlement and freshness, then use the existing outside-I/O/fresh-lock/CAS path. Record audit metadata without credentials or raw PII.

## Delivery uncertainty

`SEND_UNKNOWN`/`DELIVERY_UNCERTAIN` requires manual review. Do not retry a Telegram send unless the existing repository proves `NOT_SENT` and eligibility; never retry purchase. Monitor recovery notification state, lease expiry, duplicate POST count, duplicate delivery part/message IDs and reconciliation age.

## Rollback and historical stalled jobs

Roll back only reviewed source changes through version control/deployment; do not roll back immutable audit/history or rewrite applied migrations. Disable purchase capability first in an explicitly approved maintenance operation if a deployed worker is unsafe. Keep the original encryption key versions so encrypted evidence remains recoverable.

The P09 fix prevents new incorrectly completed no-op jobs. It does **not** automatically repair old `SUCCEEDED` DELIVERY jobs with PENDING parts or falsely completed PURCHASE jobs. Locate inconsistencies read-only, correlate encrypted supplier evidence and all delivery attempts, and escalate through manual review. Do not manually requeue or SQL-force PAID/REFUNDED; design a separately reviewed repair operation if historical data is affected. Unknown remote side effects retain their fence.

For supplier evidence, existing `FulfillmentEngine.reconcilePurchaseEvidence()` supports preview and audited recovery from already encrypted local evidence; it performs no new supplier POST. A free-form support response alone is insufficient to synthesize credentials or PURCHASED. Keep raw bank/supplier records in approved restricted storage, reference them by opaque case ID/hash, and store only redacted metadata in audit.

No platform gate was relaxed. `PLATFORM_COMPLIANCE_BLOCKED` remains the TELEGRAM_QR payment policy in `packages/payments/src/index.ts`; a passing isolated ZIP test is not approval to bypass Telegram digital-goods payment requirements.
