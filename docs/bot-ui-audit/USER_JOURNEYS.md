# Real user journeys

```mermaid
flowchart TD
  S[/start or menu] --> H[Home]
  H --> C[cats:N / categories]
  C --> L[list:category:N]
  L --> P[detail:product]
  P --> Q[qty:product]
  Q --> Q2[revisioned quantity draft]
  Q2 --> V[server quote and stock check]
  V --> X{payment enabled?}
  X -- no --> S1[orders/support; no order or money]
  X -- yes --> Y[confirmation]
  Y --> Z[payment checkout; server amount/order]
  Z --> QR[Telegram QR and payment caption]
  QR --> PC{check / resend / cancel}
  PC -- check --> QR2[edit existing QR caption]
  PC -- resend QR --> QR3[send same persisted QR intent]
  PC -- cancel --> CC[confirm cancellation]
  CC --> CXL[engine cancellation; owner/state gate]
  QR --> O[orders:N]
  O --> R[ordercheck:SS...]
  R --> RS[payment + purchase + delivery + refund states]
  RS --> RR{eligible refund request?}
  RR -- yes --> RQ[refundrequest:SS...]
  RQ --> REQ[backend request; not a refund]
  RS --> OP[owner-bound one-use order link]
  RS --> SUP[support]
```

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Confirm: valid quantity + owner/chat/token/revision
  Draft --> Expired: old/foreign/restarted session
  Confirm --> Draft: price/stock/version changed
  Confirm --> PaymentPending: backend creates one intent
  PaymentPending --> PaymentPending: status check / same intent QR
  PaymentPending --> Canceled: explicit confirmed cancel
  PaymentPending --> Paid: verified provider webhook/reconcile
  Paid --> PurchaseReconciling: provider outcome unknown
  Paid --> Delivery: approved purchase outcome
  Delivery --> Delivered: private Telegram send acknowledged
  Delivery --> DeliveryUncertain: timeout/ambiguous Telegram response
  Paid --> RefundRequested: owner eligible request
  RefundRequested --> RefundReview: owner/admin state transition
  RefundReview --> RefundPendingConfirmation: evidence still pending
  RefundReview --> Rejected: rule/verifier rejection
  RefundPendingConfirmation --> Refunded: trusted independent evidence only
```

The bot only reads/requests the transitions already owned by the repository and payment engine. It cannot set PAID, PURCHASING, DELIVERED or REFUNDED from a button label. Recovery notifications are worker outbox messages with owner snapshot and lease fencing; they never create a purchase or refund.

Back navigation uses the existing callback contract. A stale callback is acknowledged and rendered as unavailable. Category pages use 4 columns for short labels, 2 columns for long labels, max 45 categories/page; product pages remain one per row. No search/favorite/cart journey exists in the source and is therefore NOT PRESENT.
