# P15 stock check design

`SupplierAvailabilityService` performs a Partner product-detail GET immediately before checkout. It uses the existing supplier timeout/throttle/circuit breaker, a 45-second in-memory cache and single-flight per SKU. It never holds a PostgreSQL lock across HTTP. The checkout transaction then locks and revalidates the persisted product, draft revision, owner, price, cost, freshness and quantity.

`stock=0` is `OUT_OF_STOCK`; positive stock below requested quantity is `INSUFFICIENT_QTY`; positive stock is `AVAILABLE`; null, malformed or missing stock is `UNKNOWN`; inactive product is `PRODUCT_UNAVAILABLE`; transport/429/5xx/circuit failure is `SUPPLIER_UNREACHABLE`; changed cost is `SUPPLIER_PRICE_CHANGED`. Only `AVAILABLE` creates a payment intent. A failed preflight leaves no new order, QR or PURCHASE job.

Each successful or failed observation records checked time, status, reason, source, quantity and cost on `supplier_products`. This is diagnostic evidence, not a reservation. Owner `sellable` is never changed by preflight or sync. A late supplier race after QR creation is handled by the existing signed webhook -> PAID -> single PURCHASE lease path.
