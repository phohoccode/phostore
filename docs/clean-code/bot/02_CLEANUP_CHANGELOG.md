# Bot cleanup changelog

## Implemented

### Single-window order pagination

`CustomerRepository.ordersWindow(telegramUserId, offset, limit)` reads one bounded window with one sentinel row (`limit = 6` for the five-row Telegram page). `myOrders` renders the first five rows and derives `hasNext` from the sixth row. This removes the second `orders(page + 1)` query that previously ran for every full order page and callback view.

The public `orders(page, pageSize)` method remains available and delegates to the new method, so existing consumers retain page-based behavior. The interface addition is optional for lightweight/adaptor repositories; the bot keeps the old two-read fallback when an adapter does not implement `ordersWindow`.

### Regression coverage

Added `orders uses one sentinel read to determine pagination` to `apps/bot/src/p03.test.ts`. It wraps the repository method, sends `/orders` through the real bot pipeline, asserts one window read, and verifies the order remains rendered. Existing pagination, owner isolation, stale callback, link safety, duplicate update, QR, and payment tests remain unchanged.

`orderopen` now relies on the existing owner-scoped `orderLinks` lookup directly. The previous handler called `orderResolution` first and then `issueLinks`, duplicating an owner/order read before rendering the same link. A callback regression test verifies one link lookup and no resolution read.

`CustomerOrderAccess.issueLinks` now revokes existing links with one `ANY(uuid[])` update and inserts the page's new tokens with one `unnest` insert. A five-order page no longer performs one revoke and one insert per order; ownership filtering, token hashing, ten-minute expiry, audit logging and transaction boundaries remain unchanged.

## Deliberately unchanged

- Menu labels, callback grammar, callback semantics, payment state transitions, ownership predicates, database schema, provider contracts and worker/API/admin code.
- No SQL fallback, fake runtime data, supplier call, live payOS call, Telegram customer message, migration or deployment was introduced.

## Files changed

- `apps/bot/src/bot.ts`
- `apps/bot/src/p03.test.ts`
- `packages/customer/src/index.ts` and `packages/customer/src/order-access.ts` (minimal shared read/access implementation required by the bot optimizations)
- The four documents in this directory
