# payOS random order-code production runbook

1. Review migrations 0034 and 0035 and run the SELECT-only checks from `PAYOS_231_ROOT_CAUSE_AUDIT.md` against the actual API, Bot, and Worker runtime database target. Record only hostname/schema/fingerprint, never credentials.
2. Confirm payOS accepts the selected integer range and that all active processes use the same merchant/channel authority. Do not run `nextval`, `setval`, create, cancel, refund, or reset commands during preflight.
3. After explicit approval, apply migrations through the normal migration runner, then rebuild the production compose services. Keep old and new app versions compatible: both call the replaced function.
4. Perform read-only health checks. A live QR smoke is a separate approved action: one suitable checkout, verify random code, create `00`, durable QR/link, Telegram `sendPhoto`, and `PENDING`; do not transfer money or trigger fulfillment.
5. Watch `PAYOS_LINK_CREATED`, `PAYOS_COLLISION_231`, `RECONCILIATION_REQUIRED`, `PAYMENT_LINK_PERSISTED`, `TELEGRAM_QR_SENT`, and `TELEGRAM_QR_SEND_FAILED`, plus duplicate purchase jobs. Roll back application binaries if needed; never rewrite historical codes or reverse migrations destructively.

Live smoke and migration application are pending. This document does not authorize production writes.
