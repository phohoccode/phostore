# payOS webhook registration audit

Date: 2026-11-06 (Asia/Saigon).

## Observed result

The configured Cloudflare Tunnel forwards to `http://localhost:3001`. Public and local API health/readiness checks succeeded. The registered public endpoint is `POST /webhooks/payos`.

Calling the real payOS `/confirm-webhook` API with the configured merchant credentials returned HTTP 200, `code: "00"`, `desc: "success"`, and the configured webhook URL. The official Node SDK `webhooks.confirm()` also succeeded. This validates and saves the merchant webhook configuration; it does not create a payment link or transfer money.

The screenshot's earlier HTTP 400 could not be reproduced with payOS confirmation during this audit. Registration succeeded before the source changes below, so those changes must not be described as the proven cause of that earlier failure. No historical incoming request or process log is available to distinguish an earlier configuration/process state from a different rejected payload.

## Confirmed configuration defects repaired

- `compose.production.yml` did not pass the payment mode, payOS credentials, webhook URL, redirect URLs, request limits or sales-maintenance fallback into the API container. It now supplies them from the environment, retaining disabled/maintenance defaults.
- `deploy/nginx.production.conf` forwarded the webhook path to the Admin app. An exact `/webhooks/payos` location now forwards requests to the API, preserving the path and body.
- The ignored local `.env` had an extra closing quote on `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, causing Docker Compose parsing to fail. Only the extra quote was removed; the key material and live-mode choices were retained.
- `.env.example` documents the canonical API path; `.env.production.example` includes the missing payOS configuration placeholders.

These production configuration changes were validated locally and were not deployed. The current local tunnel points directly to the API and does not use production Nginx.

## Verification

- Real payOS confirmation: HTTP 200 / code `00`; merchant/account fields excluded from this report.
- Signed local/public diagnostic sample: HTTP 200; invalid signature: HTTP 400. These were synthetic probes, not bank transactions.
- API regression suite: 31/31 passed, including a LIVE-mode, official-SDK-verified sample, invalid/missing/tampered signatures, replay deduplication, and no order/payment/purchase-job creation for a confirmation referring to an unknown order.
- API tests ran against isolated local schemas with payment/purchase environment modes disabled in the test child process. The configured live runtime flags were not changed. A preceding run inherited the local purchase-live setting and correctly rejected its synthetic fulfillment fixture; explicitly isolating the test environment resolved that failure.
- Workspace typecheck passed; API typecheck and ESLint passed after the final regression test was added.
- `docker compose -f compose.production.yml config --quiet` and `config --services` passed.
- Nginx 1.27 Alpine `nginx -t` passed using the edited configuration in an ephemeral container.
- `git diff --check` passed.

Webhook signature verification, durable processing before acknowledgement, ownership/amount/reference matching and payment-state protections were not relaxed. No payment link, supplier purchase, refund or delivery was initiated by this audit. Actual receipt of a real bank payment remains a separate verification step.

For future local sessions, start the API with the current `.env`, keep the tunnel running against port 3001, and register the current HTTPS URL ending in `/webhooks/payos` in payOS. A Quick Tunnel URL may change when a new tunnel starts. The environment variable records the intended public address; it does not automatically update the merchant dashboard at API startup.
