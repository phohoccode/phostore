# P04 UI handoff — Cart & Website Checkout

This document is the backend handoff for Gemini's existing Customer app routes `/cart`, `/checkout` and `/account/*`. It does not redesign Customer or Admin components.

## Cart states

- Empty: show the existing catalog link and no checkout action.
- Editing: keep canonical product ID and integer quantity in client state; send only IDs and quantities to `/checkout/quote`.
- Sold out/unavailable: show the server error and remove/refresh the affected line.
- Quantity invalid or above stock: show the server bound/current available stock and keep checkout disabled.
- Price or quote changed: discard the old quote, display the new server price and ask the customer to review before submitting.
- Multiple SKUs: quote may show all lines and the total, but checkout is disabled with `MULTI_ITEM_CHECKOUT_UNSUPPORTED`. Do not split into several payments.

## Checkout states

1. `PENDING` / `CREATE_PENDING`: show provider link/QR and a polling state.
2. `CREATE_UNKNOWN` or `RECONCILE_REQUIRED`: show “đang đối soát”; do not create another payment automatically.
3. `PAID`: show payment confirmation and link to the owned order history. Payment is not delivery.
4. `PAYMENT_REVIEW`: show support/reconciliation guidance; stop automatic retry.
5. `EXPIRED`, `CANCELED`, `FAILED`: show the available retry path, which starts a new idempotency key only after the previous intent is terminal.
6. Fulfillment pending/processing: show that the order is paid and being prepared.
7. Delivered/download: wait for P05's authenticated delivery eligibility and retention contract. No download CTA is allowed from `PAID` alone.

A return/cancel URL is only navigation. The UI must refresh from `GET /checkout/:token`; URL query parameters never become PAID evidence.

## Ownership and responsive behavior

Production requests carry the Supabase bearer session through the existing BFF/client auth integration. The API binds the order and payment to the resolved customer. A token from another account must render a generic not-found state. Poll with a bounded interval/backoff and stop on terminal payment states; avoid a request storm on mobile reconnects.

Order history uses existing `/customer/orders` and `/customer/orders/:id`. Filter/display the `WEBSITE` channel and show payment, purchase and fulfillment states separately. Do not render supplier identifiers, costs, provider secrets, raw escrow or Telegram owner snapshots.

Browser E2E, mobile visual QA and live payOS smoke require the UI implementation and an isolated provider fixture; they are not evidence supplied by this backend change.

