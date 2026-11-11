# payOS Telegram QR E2E QA

The isolated harness uses disposable PostgreSQL schemas, the injected payOS transport, and a fake grammY transport. The success assertion is concrete: provider create returns signed `00`, `payment_intents.qr_payload` and `checkout_url` are durable, `engine.qr()` returns the owner-scoped payload, PNG decoding succeeds, and Telegram receives `sendPhoto`.

Regression coverage includes duplicate callbacks, concurrent engines, persisted QR resend, Telegram photo failure without a new POST, signed webhook binding, 231 reconciliation, malformed/timeout/429/101 responses, and no fulfillment on unknown ownership. Existing suites cover the normal live-shaped fixture and bot photo path.

Run:

```text
pnpm --filter @sumistore/payos test
pnpm --filter @sumistore/payments test
pnpm --filter @sumistore/database exec tsx --test src/payos-231-migration.test.ts
pnpm --filter @sumistore/bot test
pnpm typecheck
pnpm lint
pnpm build
pnpm test
```

No command creates a live payment, cancels a live link, sends money, or purchases supplier stock.
