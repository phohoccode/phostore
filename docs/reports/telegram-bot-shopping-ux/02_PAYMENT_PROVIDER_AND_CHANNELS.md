# Payment Provider and Channels

- The existing payOS adapter is VND/QR and is appropriate for the existing website checkout contract.
- Telegram digital goods cannot use payOS QR as a substitute for Stars. The Bot UI therefore keeps product, quantity and order confirmation independent from payment activation.
- The current Telegram runtime has no configured Stars price table, invoice creation, `pre_checkout_query` approval, `successful_payment` reconciliation or Stars refund path.
- `PAYMENT_RUNTIME_MODE=live` with `TELEGRAM_QR` remains rejected by the platform policy guard. No real payment, QR, webhook or supplier purchase was run during this change.
- To enable compliant Telegram checkout, add a reviewed Stars adapter with per-product XTR prices, invoice payload binding, pre-checkout validation, successful-payment identity/amount checks, idempotency, expiry and refund handling. Do not derive XTR from VND.
