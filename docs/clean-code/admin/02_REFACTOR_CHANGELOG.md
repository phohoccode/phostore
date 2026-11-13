# Admin refactor changelog

## `apps/admin/src/app/page.tsx`

The dashboard order drawer now owns an `AbortController` and monotonically increasing request ID. Selecting another order aborts the previous detail request; unmount aborts the active request; aborted, stale and out-of-order responses are ignored before state updates.

This keeps the existing API contract, drawer layout, labels and error text. It only prevents obsolete detail data from winning a race and avoids work after navigation.

## `apps/admin/src/app/wallet/page.tsx` and `apps/admin/src/lib/wallet-read.ts`

The wallet page now uses one snapshot read path for initial load, retry and background refresh. A small read gate skips a background poll while a foreground read is active and fences stale responses with a sequence token. This removes duplicated success/error handling and prevents an older wallet response from replacing a newer one without changing polling cadence or the refresh mutation.

`wallet-read.test.ts` covers overlapping polls, foreground replacement and stale completion.

## No backend or contract changes

No API, Worker, Bot, migration, payment, fulfillment or shared package files were changed. No optimistic payment/delivery/refund state was introduced. Existing list fetches, auth handling, badge freshness and polling policies remain intact.
