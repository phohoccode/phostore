# P04 CanBoSo UI Handoff

No UI files changed in P03. Existing checkout cannot publish CanBoSo products yet.

Use supplier/product snapshots and typed purchaseRequirements. Inputs: customerEmail; slotMonths only from verified allowedMonths for Business Slot; customerAccounts with one identifier per quantity for upgrades. Never infer consent from login email or request customer passwords. Validate before order/payment creation; encrypt sensitive input snapshots.

Expose safe pending/manual/reconciling/ready/delivered states separately. Suggested copy: “Nhà cung cấp đang xử lý đơn”, “Đơn cần được đối soát”, “Sản phẩm đã sẵn sàng”. RECONCILING plus a PENDING outcome represents manual supplier processing in the current backend.

Checkout, customer order status and Admin fulfillment views will need P04 work. Owner/Admin operations must use existing authenticated reconciliation and audit paths, accept redacted evidence, and retry delivery only. No unconditional repurchase or manual paid command. Website delivery remains website; Telegram requires verified ownership.
