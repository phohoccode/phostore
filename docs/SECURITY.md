# Security

Secrets (Bot token, Partner API key, payOS credentials, webhook secret and encryption key) are server-only in a secret manager or environment. Never place real secrets in chat, git, browser bundles, URLs or logs. Redact auth headers, API IDs, payment secrets and fulfillment credentials.

Encrypt digital fulfillment at rest with AES-256-GCM or KMS envelope encryption; store nonce, auth tag and key version; decrypt only after a server-side ownership check. Rotate keys with versioned re-encryption.

Use OIDC/session admin auth, role checks and step-up for refund, credential and reconciliation actions. Customer website and Telegram links are short-lived, one-time, rate limited and bound to a private Telegram user ID. Every order read checks ownership server-side. Use RLS, secure cookies, CSRF/CSP, CORS and rate limits.

Sanitize supplier descriptions and fulfillment. Do not expose raw supplier JSON, cost, provider order IDs or unnecessary source links. Audit price/sell-switch changes, webhook quarantine, reconciliation, decrypt/delivery and state overrides. Alert on signature failures, queue age, balance anomalies and possible credential exposure.
