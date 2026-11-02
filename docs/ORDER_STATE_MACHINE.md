# Order state machines

```mermaid
stateDiagram-v2
 [*] --> PENDING_PAYMENT
 PENDING_PAYMENT --> PAID: verified payment
 PENDING_PAYMENT --> PAYMENT_EXPIRED: expiry confirmed
 PENDING_PAYMENT --> PAYMENT_MISMATCH: invalid amount/order
 PAID --> PURCHASE_QUEUED: atomic enqueue
 PURCHASE_QUEUED --> PURCHASING: worker lease
 PURCHASING --> DELIVERING: supplier completed + encrypted item
 PURCHASING --> SUPPLIER_RECONCILING: timeout/unknown
 PURCHASING --> PURCHASE_FAILED: definitive failure
 SUPPLIER_RECONCILING --> PURCHASING: safe verified continuation
 SUPPLIER_RECONCILING --> REFUND_REVIEW: manual decision
 DELIVERING --> DELIVERED: delivery confirmed
 DELIVERING --> DELIVERY_FAILED: definitive delivery failure
 DELIVERY_FAILED --> DELIVERING: delivery retry only
 PURCHASE_FAILED --> REFUND_REVIEW: paid order
 REFUND_REVIEW --> REFUNDED: approved and provider-supported
```

Only verified payment enters `PAID`. An order has one intent and one stable ref. Reconciliation blocks blind POST. Delivery retries never create purchase attempts. `REFUNDED` requires explicit policy and provider evidence.

A worker claims rows in a short transaction with `FOR UPDATE SKIP LOCKED`, lease and heartbeat, commits, then calls the supplier outside the transaction. Completion uses compare-and-set. Crash before POST leaves a recoverable queue; crash after POST before a response becomes reconciliation, never a new intent.
