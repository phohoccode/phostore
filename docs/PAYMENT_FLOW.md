# Payment flow and compliance

`PAYOS_QR_IN_TELEGRAM_DIGITAL_GOODS = COMPLIANCE_BLOCKED`. The VND production path is an independent website. Telegram remains a menu, catalog, safe-link, order lookup, support and notification channel; it must not redirect only to evade Stars.

```mermaid
sequenceDiagram
 participant U as Browser
 participant W as Website API
 participant DB as PostgreSQL
 participant P as payOS
 participant Q as Worker
 participant S as SumiStore
 U->>W: select approved product
 W->>DB: read sellable product and snapshot price
 W->>P: create link with exact orderCode, amount and expiry
 P-->>W: QR/link/provider refs
 W-->>U: checkout link
 P->>W: signed webhook
 W->>P: reconcile if event is missing/late
 W->>DB: verify, insert payment, enqueue purchase atomically
 Q->>DB: claim intent with lease
 Q->>S: POST once with stable partner_ref
 S-->>Q: completed or uncertain result
 Q->>DB: encrypt fulfillment and create delivery job
 Q-->>U: owned delivery/status
```

Webhook checks are signature, provider event uniqueness, order code, amount/currency, expected status and order ownership. Invalid or ambiguous events go to quarantine/reconciliation. Return URL, screenshots and a user confirmation button are not proof. Duplicate webhook is a no-op.

Payment states: `PENDING_PAYMENT -> PAID`, or `PAYMENT_EXPIRED`, `PAYMENT_MISMATCH`, `PAYMENT_RECONCILING`. A valid payment and purchase enqueue commit together. Supplier timeout never triggers blind re-POST or automatic refund.

A future Stars adapter may expose `createInvoice`, `answerPreCheckout`, `handleSuccessfulPayment`, and provider-supported refund, with XTR accounting separate from VND.
