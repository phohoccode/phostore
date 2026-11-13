# P02 handoff to Gemini

Use [`P02_CUSTOMER_API_CONTRACT.md`](./P02_CUSTOMER_API_CONTRACT.md) as the only Customer Dashboard data contract.

UI should call the same-origin Customer BFF or server-side API adapter with the existing authenticated session. It may render `/customer/me`, `/customer/overview`, `/customer/orders`, `/customer/orders/:id`, `/customer/orders/:id/delivery` and `/customer/connections`, including loading, empty, 401, 404 and 503 states. Display `statusLabel` and the state fields returned by the server; do not infer payment or delivery success in the browser.

The UI must not exchange provider codes, store Supabase tokens, accept a `customer_id` or Telegram ID from query/body, expose supplier data, or create a second Telegram OAuth flow. Download remains the existing CSRF-protected Customer BFF action and is enabled only when the delivery response says `AVAILABLE`.

Gemini may edit Customer page/components, styles and UI tests. Do not edit `apps/api/src/customer-auth.ts`, `apps/api/src/customer-dashboard.ts`, identity repositories, migrations, callback/session code or security boundaries as part of UI work.
