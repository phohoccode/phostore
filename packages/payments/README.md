# Payments module boundaries

`src/index.ts` preserves the package's public exports. `payment-engine.ts` keeps
the existing constructor, methods and getters as a facade; consumers do not
need to import internal modules.

- `payment-intent.ts`: reserve checkout orders, stock and idempotency keys.
- `payment-quote.ts`: website quotes, signatures and purchase input binding.
- `payment-provider.ts`: create links and resolve ambiguous creation/collisions.
  Creation and create-recovery stay together because recovery may reserve and
  create a replacement only after proving a historical collision.
- `payment-webhook.ts`: signature verification, durable inbox and receipt drain.
- `payment-reconciliation.ts`: status polling, durable claims and pending recovery.
- `payment-cancellation.ts`: customer cancellation and cancellation recovery.
  Cancellation is not a refund; existing refund-state guards remain in place.
- `payment-status.ts`: owned payment views, QR access and local expiry.
- `payment-notifications.ts`: payment and recovery notification dispatch.
- `payment-read-model.ts`: admin lists, details, health and metrics.
- `payment-repository.ts`: runtime gates, transaction lifecycle, ownership,
  audit/notification writes, logging and shared view projection.
- `payment-state-machine.ts`: checkout outcome projection.
- `payment-runtime.ts`: runtime configuration, provider selection and stock preflight.
- `payment-shared.ts`: common types, errors, query projections and identifiers.

Domain operations receive one repository explicitly. Internal modules do not
import the facade or package barrel, and module imports are acyclic. The actual
payOS transport adapters remain in `@sumistore/payos`.

## Invariants to preserve

- Keep database locks and transaction boundaries around the same operations.
- Commit reservations before provider POSTs; ambiguous outcomes require lookup,
  not another create request.
- A LIVE paid receipt requires a verified webhook, including early-webhook and
  replay protection. Lookup results alone cannot authorize fulfillment.
- Keep ownership, merchant/link/amount binding, stock holds and cancellation
  fences intact across retries and concurrent instances.
- Log safe diagnostics only; never include QR payloads, callback tokens or raw
  provider exceptions.

Run `pnpm --filter @sumistore/payments test` for checkout races, webhook replay,
provider collision/recovery, cancellation, runtime gates and purchase inputs.
