# API changes

## Behavior fix

`AdminReadRepository.getCustomer` now forwards the caller role to `listOrders`. Owner customer detail therefore keeps owner-authorized `customerDisplay` and masking semantics in `recentOrders`; admin responses remain redacted. A regression assertion in `admin-read.test.ts` proves the owner path.

## Read-path performance changes

- `AdminReadRepository.overview` starts KPI aggregation and the supplier wallet snapshot together.
- `OrderResolutionService.list` starts the page query and independent total-count query together.
- Fulfillment detail starts timeline and recovery-notification reads together.
- Fulfillment health starts its independent summary, event, queue, operations and runtime-control reads together.
- Catalog wallet starts snapshot and latest balance-run reads together; catalog health starts successful-run and latest-run reads together.

Each change preserves the existing SQL predicates, row mapping, ordering, pagination, transaction boundaries and public DTOs. No provider call, migration, index, cache or fallback database path was introduced.

## Deliberately unchanged

- No endpoint, method, status, response shape, payment/refund/fulfillment state or schema changed.
- No real payOS, supplier or Telegram request is made by API tests.
- No production database write, migration, reset, deployment or restart is part of this batch.
