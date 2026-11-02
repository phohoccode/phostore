# P04 payOS QR in Telegram specification

## Scope and policy

The selected UI is an image QR sent by the bot, with VND amount and an expiry. It is a technical test of the integration boundary. Telegram digital goods sold inside a bot must use Stars (XTR); therefore this channel is marked `PLATFORM_COMPLIANCE_BLOCKED` and cannot be promoted to commercial production by changing an environment flag.

## QR contract

The backend accepts only a TEST QR payload beginning with `TEST_ONLY|`, bounded to 2048 characters. The bot encodes that exact payload into a 384px PNG and sends it with `sendPhoto`. Each order has a distinct order code and payload. The caption includes `TEST — KHÔNG CHUYỂN KHOẢN`, public order code, approved title, quantity, VND amount, ICT expiry, translated status and the no-transfer warning. Buttons contain only compact callbacks: `paycheck`, `paycancel`, orders and home.

The customer never receives a checkout URL, QR payload, bank account, raw provider body, checksum key, supplier data, internal UUID or Telegram ID. The provider checkout URL is retained only in the backend payment record and is not part of the customer DTO.

## payOS SDK boundary

The pinned SDK is `@payos/node@2.0.5`. The adapter calls `paymentRequests.create`, `paymentRequests.get`, `paymentRequests.cancel` and `webhooks.verify`. Create/GET responses are schema checked; cancellation checks the signed response's order code and performs a schema-checked GET before applying state. A signed webhook is accepted only when SDK verification succeeds; the outer `success` flag is not treated as proof by itself. A GET is `PAID` only for one identifiable transaction whose amount equals `amountPaid`; the engine separately requires that amount to match the order snapshot. Ambiguous transaction lists become `PAYMENT_REVIEW`.

The test SDK has dummy credentials, no retries, a three-second timeout and a rejecting/injected transport. It cannot reach a merchant endpoint. Live configuration remains unavailable under the P04 policy gate.
