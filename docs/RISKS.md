# Risks

1. **Telegram compliance:** payOS QR in a bot for digital goods may violate Stars policy. Mitigation: independent VND website, separate Stars adapter, compliance-blocked flag and policy review.
2. **Duplicate supplier purchase:** `partner_ref` idempotency is unverified. Mitigation: unique intent, stable ref, one POST, history reconciliation and manual gate; no exactly-once claim.
3. **Unknown supplier result:** timeout can follow a wallet debit. Mitigation: reconciliation state, no blind retry/refund, evidence-based operator decision.
4. **Payment spoof/mismatch:** forged, wrong-amount, late or duplicate webhook. Mitigation: HMAC/signature, provider reconciliation, unique IDs and order/amount checks; return URL is UX only.
5. **Credential/fulfillment leak:** raw supplier account or API key may escape. Mitigation: server-only secrets, AES-GCM/KMS, redaction, RLS, ownership checks and sanitized delivery.

Other risks are resale rights, stock/balance races, webhook outage, Telegram delivery failure, admin misuse, lease bugs and SDK drift. They are tracked in the uncertainty backlog and P07 gate.
