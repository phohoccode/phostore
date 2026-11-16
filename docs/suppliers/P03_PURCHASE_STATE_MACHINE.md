# P03 Purchase State Machine

The existing enums remain compatible:

| Domain | Existing representation |
|---|---|
| Customer payment | Verified PAID required; PENDING/EXPIRED/REVIEW cannot purchase |
| Intent/in flight | supplier_purchases QUEUED -> PURCHASING, durable attempt and lease |
| Accepted complete | PURCHASED, only after encrypted valid entitlement persistence |
| Accepted manual pending | RECONCILING with PENDING normalized outcome and supplier reason |
| Unknown | RECONCILING, no automatic POST retry |
| Known rejection | FAILED / PURCHASE_FAILED |
| Customer delivery | NOT_READY -> DELIVERING -> DELIVERED; failure/uncertainty tracked separately |

Supplier paid never means customer delivered. Pending responses create no entitlement. Delivery uses the order's website or Telegram channel. Delivery retry never invokes purchase. Expired purchase leases enter reconciliation and stale fencing tokens cannot commit.

Manual review uses existing reconciliation cases and encrypted evidence. Missing history is not proof of no charge. No new callback or refund API is invented.
