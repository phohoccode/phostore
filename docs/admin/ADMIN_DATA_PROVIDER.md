# Admin browser data provider

`apps/admin/src/lib/admin-data-provider.ts` is the compatibility entry point for
`LiveAdminDataProvider`, `getAdminDataProvider`, existing error exports and DTO aliases.
It binds domain functions to one `AdminQueryClient` per instance. It contains no
endpoint selection, query serialization or response projection.

## Domain ownership

Each module in `apps/admin/src/lib/admin-data/` owns its interface and factory:

| Module                    | Contract and behavior                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| `catalog.ts`              | Products, categories, offers, versioned updates, binary website images and cache invalidation, sync runs |
| `supplier.ts`             | Supplier enumeration, health/sync/sales, bounded generic metadata reads                                  |
| `wallet.ts`               | Existing operational wallet GET/refresh paths                                                            |
| `canboso.ts`, `vuavia.ts` | Legacy typed supplier read/refresh methods and reconciliation compatibility                              |
| `payment.ts`              | Payment list/detail, metrics, health and reconciliation                                                  |
| `fulfillment.ts`          | Fulfillment reads and review/delivery mutations                                                          |
| `order.ts`                | Orders and revision/evidence-preserving resolution actions                                               |
| `customer.ts`             | Customer list/detail                                                                                     |
| `overview.ts`             | Overview projection, live revenue and badge response guards                                              |
| `settings.ts`             | Settings validation and bot content/commands                                                             |
| `content.ts`              | Announcements and discounts                                                                              |

`contracts.ts` combines the domain interfaces into `AdminDataProvider` and re-exports
existing public type names. Wire request types now come from `packages/contracts/src/admin-api.ts`, shared with
`@sumistore/admin-server`. Browser filter types retain UI-specific status strings and
normalize sentinels such as `ALL` before sending requests. Catalog DTO aliases also
re-export the common contracts. Domain implementations receive parameter types from
their interface through contextual typing; they do not maintain a second set of
parameter signatures. CanBoSo product/order metadata now use `CanbosoReadResponse<unknown>`
instead of `any`; wire payloads stay unchanged.

`compose.ts` combines statically checked domain providers. The facade's declared
method types and assignments are checked against `AdminDataProvider`. Missing or
incompatible methods fail typecheck without proxy dispatch or type assertions.

## Extending and consuming

Add endpoint behavior and its contract to the owning domain. Keep the compatibility
facade bindings in sync when adding a public method. A new domain also needs an entry
in `contracts.ts` and `compose.ts`. Generic supplier integrations following the shared
read contract do not need new vendor-specific methods here.

Hooks and actions should accept `Pick<DomainDataProvider, ...>` for just the methods
they use. Payment/order/fulfillment hooks, resolution actions and product drawer/image
consumers use these smaller contracts; callers can still pass the full facade.

`AdminQueryClient` remains the sole browser transport boundary: same-origin cookies,
CSRF on mutations, timeout/abort propagation, no-store and error envelopes. Domain
factories never create additional clients or acquire supplier/server credentials.
Existing domain response guards, paths, filters and mutation payloads are preserved.

## Validation

`admin-data-provider-contract.test.ts` covers cross-domain filters, encoded search,
exact public order codes, detached functions, per-instance CSRF isolation, mutation
revisions/evidence, no mutation retries, live-only revenue and response guards.
Existing supplier wallet, image, generic fourth-supplier and UI hook tests cover
compatibility. All requests in these checks use local fixtures or intercepted fetch.
