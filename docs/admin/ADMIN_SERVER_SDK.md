# Admin server SDK boundaries

The browser data provider and server SDK are separate security boundaries:

| Layer                        | Responsibility                                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Browser `admin-data/*`       | Same-origin cookies, CSRF, abort/timeout, UI filter sentinels and view-model projection                        |
| Server `admin-server`        | Server bearer/session, backend membership checks, GET retry/refresh, safe upstream errors and binary transport |
| `contracts/src/admin-api.ts` | Shared wire query/patch/sync types used by both layers                                                         |

Neither transport imports the other. Shared request types and DTOs avoid duplicated
wire definitions; browser-only filters such as `ALL` stay in the browser adapter.

## Layout

- `index.ts` retains `AdminServerClient`, `createAdminServerClient`, auth/error/type
  exports and opaque session exports. It binds the existing endpoint methods through the compatibility facade.
- `auth.ts` owns token normalization, session sources and the existing error classes.
- `transport.ts` owns one internal transport per client: bearer headers, correlation
  IDs, no-store, redirects, bounded timeout, GET retries and one refresh attempt.
- `transport-policy.ts` owns origin validation, retry policy and safe publish reasons.
- `domains/*` owns finite endpoint paths and domain contracts. Catalog, supplier,
  wallet, payment, fulfillment, order/customer, overview, settings and content are
  composed by `domains/compose.ts`.
- `domains/canboso.ts` and `domains/vuavia.ts` retain legacy supplier methods, response
  types and provider-specific timeouts. Generic supplier metadata reads continue to
  use the shared finite read contract, including a fourth source.
- `domains/helpers.ts` owns path/query helpers shared only inside the SDK.
- `session.ts` retains encrypted cookie session persistence and CSRF/Origin policy.

The root package exports finite methods and domain API types. It does not export the
internal arbitrary-path transport or domain factories. Existing constructor/factory,
method names, error identities and query type aliases remain available. Domain
implementations infer their parameter types from their contract; overloads and the
generic supplier read method retain explicit typing where needed.

## Changes and validation

Add endpoint behavior to its domain and bind any new public method in the facade.
Add wire request types to contracts when both layers need them. Keep UI mapping in
the browser provider and session/retry policy in the server transport.

Transport/auth/endpoint method bodies were compared to the previous implementation.
Existing SDK tests cover bearer, retries, refresh, safe errors, telemetry, session
membership, supplier timeouts and mutation behavior. Composition tests add detached
methods, query encoding, binary uploads/deletes and factory browser rejection. Admin
BFF and browser-provider tests verify the public compatibility facade and shared
request contracts using intercepted fetch or local fixtures.
