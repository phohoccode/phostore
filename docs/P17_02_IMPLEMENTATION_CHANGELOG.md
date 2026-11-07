# P17 Implementation Changelog

- Added forward-only migration `0026_p17_order_resolution.sql`.
- Added forward-only migration `0027_p17_refund_guards.sql` to align database evidence/transition guards with the Owner service and prevent direct unverified pending/refund transitions.
- Added `OrderResolutionService` and authenticated Admin read/action routes.
- Added an optional trusted refund-verifier boundary; default runtime remains fail-closed and refuses unverified `REFUNDED`.
- Added customer-owned read/request methods and Bot callbacks `ordercheck` and `refundrequest`.
- Reused `recovery_notifications` with event dedupe; no second consumer was created.
- Kept supplier lookup and PayOS refund writes disabled because source evidence does not support them.
- Preserved the historical local checksum for `0026` with schema-verified migration compatibility, then applied `0027` forward-only.
- Root `pnpm test` now sets the isolated test flags before running all workspace tests.
- No Admin UI redesign or payment/purchase/delivery transition change was made.

Activation: run the normal forward-only migrations (`0026` then `0027`) before enabling the new Bot callbacks. Do not run either migration against production without the normal deployment review.
# Incremental chatbot UX follow-up

- Added a reusable delivery presentation helper that marks the public order code as Telegram `code` text and supplies a native `copy_text` action.
- Applied the helper to fulfillment delivery and P16B recovery notifications; recovery notices now include status, refund, and open-order actions where appropriate.
- Added a customer `Mở đơn` callback that validates the owner-scoped P10 link server-side and falls back to copyable link text when Telegram rejects the URL.
- Added isolated coverage for the delivery copy presentation and P17 open-order action.

