# P03 Current State Audit

P03 extends the P01/P02 supplier registry and P05/P08 fulfillment engine. Existing payment verification, durable jobs, leases/fencing, encrypted evidence, entitlements, reconciliation cases and channel-specific delivery are reused.

The missing CanBoSo purchase provider is now registered in the worker. It is inert on construction and disabled by default. CanBoSo intents persist one random idempotency key and an immutable request fingerprint before dispatch. Input escrow uses the existing encryption mechanism.

Eligibility requires database approval, an enabled supplier/offer, VND terms, current stock/sync information and an approved order snapshot. Products requiring new customer UI inputs remain blocked. No UI changes are included.

SumiStore keeps its existing provider, operation identity, payment and delivery paths. Migration 0050 is additive. Rollback disables the feature and rolls back application code while retaining additive schema and encrypted evidence. Do not delete intents or reconciliation cases.

Public OpenAPI and the supplied rendered Swagger HTML were inspected. Exact history correlation, idempotency retention and delayed fulfillment lookup remain unverified. No live purchase was performed.
