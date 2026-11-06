# Existing order JSON delivery incident — 2026-11-07

Order `SSC06305BD4FE32382` was inspected read-only after the owner reported that payment was received but the account was missing. The database confirms PAID, purchase RECONCILING, fulfillment NOT_READY, one supplier attempt and zero Telegram delivery attempts. No purchase retry, payment change or credential delivery was performed during diagnosis.

The encrypted supplier evidence records HTTP 200, `success=true`, `code=ORDER_COMPLETED`, with the completed order under `data`. The old parser required HTTP 201 and an `order` envelope. The supplied account is a 4495-character, 16-line JSON credential containing session/token information; the old 1500-character single-line text validator also could not represent it. The account was retained in encrypted evidence rather than lost or marked delivered.

Read-only validation confirms matching partner reference, supplier SKU, qty=1, VND total cost and original purchaser identity. The item's 1-based index is correct and `raw`, `key`, and `plain_accounts` agree. No raw credentials, token values or supplier order identifiers are reproduced here.

The parser now accepts this observed envelope with strict identity, amount, quantity and representation checks. The delivery planner preserves the exact JSON bytes as an in-memory protected Telegram document; its caption contains order/item information only. Plain text delivery and durable SENT/SEND_UNKNOWN behavior remain in use.

The explicit evidence recovery preview returned:

```json
{
  "ready": true,
  "publicCode": "SSC06305BD4FE32382",
  "quantity": 1,
  "parts": 1,
  "attachments": 1,
  "supplierPosts": 0,
  "reconciled": false
}
```

Network access was forcibly disabled inside that preview process. Preview made no database mutations and queued no delivery. Execution is separate from normal worker recovery, consumes the stored encrypted response, validates original owner/payment/snapshots, creates one encrypted fulfillment/outbox and records the actor. It never calls supplier purchase. An active worker can immediately send the queued file.

Isolated QA: supplier 21/21, worker 21/21, fulfillment 16/16. Checks cover exact document bytes, original private recipient, protected upload, blocked/timeout handling, malformed evidence, owner/payment/integrity refusal, concurrent recovery, actor audit and no second supplier POST. Workspace typecheck/lint and supplier/fulfillment/worker builds pass.

The owner subsequently explicitly approved: “Đồng ý giao file JSON của đơn này.” The recovery was executed once for this exact order with actor `owner:approved-json-delivery:2026-11-07`. Network access was disabled in the recovery process; it queued only the existing entitlement, and the active production worker performed the authorized Telegram send.

**Current live outcome: DELIVERED.** Read-only verification confirms:

- Payment PAID, supplier purchase PURCHASED, fulfillment DELIVERED; both worker jobs SUCCEEDED.
- One original supplier attempt; zero additional supplier POSTs, payment changes or purchases during recovery.
- One delivery attempt and one SENT part, Telegram message ID **123**; attempt timestamp **2026-11-07 01:16:50 Asia/Ho_Chi_Minh**. The live transport accepts success only for a positive message ID in the stored purchaser's private chat.
- File **`SSC06305BD4FE32382-1.json`**, **4495 UTF-8 bytes**. The planned document/encrypted fulfillment matches the original supplier item byte-for-byte; original order, purchase and fulfillment owners match. Validation decrypted only in memory and printed booleans/counts, never account contents.
- Approval actor recorded once in `audit_logs`; reconciliation case RESOLVED.

This verifies a real, owner-approved delivery recovered from an existing supplier success. It is not evidence of a fresh controlled supplier purchase smoke or of supplier-side idempotency/lookup guarantees. No resend or purchase replay is needed.
