# Global legacy guard audit

Date: 2026-11-05 (Asia/Ho_Chi_Minh)

This audit replaces the phase flags used by the runtime with two explicit capability modes:

- `PAYMENT_RUNTIME_MODE=disabled|test|live`
- `PURCHASE_RUNTIME_MODE=disabled|test|live`

The former sales and payment feature-flag family is no longer parsed or used by runtime code. It was removed from `.env.example`, `.env.production.example`, Compose configuration and the local `.env` (secret values were not printed or staged).

## Implemented

- Added `LiveQrPayosAdapter` and `liveSdk` in `packages/payos/src/p04.ts`.
- LIVE payOS requests use configured credentials, HTTPS URLs, bounded timeout/retries, SDK response signatures and exact order/amount checks.
- TEST and LIVE payment modes are represented in contracts and the additive migration `0010_runtime_capabilities.sql`.
- Website-only checkout capability is exposed through `POST /checkout` and `GET /checkout/:token`; Telegram remains TEST-only and cannot construct a LIVE engine.
- Added a fake-transport contract test for the LIVE adapter. It proves live response parsing without creating a provider transaction.
- `LivePartnerPurchaseProvider` now performs the authenticated supplier POST and classifies uncertain results. The worker still requires a separately wired live fulfillment handler before purchase jobs can run.
- Removed phase-tagged response errors from the public API compatibility paths and replaced them with capability-oriented errors.

## Guards intentionally retained

- payOS webhook SDK signature verification, exact amount/currency/link/order matching, replay/reference reuse protection, idempotency locks and reconciliation states.
- Telegram digital-goods policy: `TELEGRAM_QR` cannot use a LIVE payOS provider. A Telegram test QR is explicitly non-payment data.
- Synthetic fulfillment fixtures remain isolated to TEST providers and isolated schemas. They cannot be enabled by an environment boolean or production runtime.
- Supplier ambiguous-result handling never retries a POST blindly. Historical-order lookup is still `NOT_SUPPORTED` until the supplier contract proves it.
- Authentication, authorization, CSRF/origin checks, encrypted fulfillment and lease fencing remain unchanged.

## Verification

- `pnpm typecheck` passes for all workspace packages and apps.
- payOS tests pass, including the LIVE adapter contract test: `8/8`.
- payment tests pass: `12/12`.
- supplier tests pass: `19/19`.
- fulfillment tests pass: `16/16`.
- API tests pass: `29/29`.
- `pnpm db:migrate` applied `0010_runtime_capabilities.sql` and `0011_live_fulfillment_contract.sql` to the local database.

## Not verified live

No real payOS payment, supplier purchase, Telegram message or fulfillment delivery was initiated during this audit. The repository now has a LIVE payOS adapter and website checkout route, but production activation remains `NOT_VERIFIED_LIVE` until the operator supplies a permitted website origin, confirms the payOS webhook URL, and separately approves a controlled provider transaction. The Telegram direct QR path remains blocked by the platform requirement and is not a legacy development guard.
