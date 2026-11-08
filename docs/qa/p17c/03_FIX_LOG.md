# Fix log

## FIX-01: server snapshots were not present in the resolution DTO

**Symptom:** Gemini's table had to use a product title map or an order-code fallback, and the drawer defaulted quantity to `1`. The resolution row could therefore show synthetic product/quantity values.

**Root cause:** `AdminOrderResolutionDto` exposed amount and states but not the immutable `orders.product_title_snapshot` and `orders.quantity` fields.

**Fix:** Added nullable `productTitle` and numeric `quantity` to `packages/contracts/src/admin.ts`; selected and mapped both fields in `apps/api/src/order-resolution.ts`; changed `OrderResolutionsTable` and `OrderResolutionDrawer` to use those DTO values. Added API/UI regression assertions.

## FIX-02: unverified capture was displayed as a paid amount

**Symptom:** The UI could fall back from missing `capturedAmountVnd` to `amountVnd`. That would present an order snapshot as if it were verified payment evidence.

**Fix:** Both desktop/mobile table views and the drawer now render `Chưa xác minh` when `capturedAmountVnd` is null. A regression test asserts that `50.000` is absent for a null capture.

## FIX-03: browser harness used a brittle exact title locator

**Symptom:** The first browser run passed login, desktop and mobile queue checks but the drawer step could not find the fixture title with an exact text locator, even though the real server-sourced title was rendered in the row.

**Fix:** `apps/admin/__tests__/p17-browser.mjs` checks the real title through the rendered `<main>` content and uses JavaScript Unicode escapes for stable Vietnamese selectors. The rerun passed all four actions with zero console errors.

No financial or supplier safety gate was weakened. No runtime fixture fallback was added. Gemini layout, spacing, typography and interaction patterns were preserved.

## FIX-04: cross-endpoint product-title fallback removed

**Symptom:** The table still accepted a title map from the general orders endpoint when the resolution DTO title was absent, which could display data from a different projection.

**Fix:** Removed the `productTitles` prop and page-level map. Resolution rows now use only their own immutable `productTitle` snapshot, with a neutral unknown label when the snapshot is null.
