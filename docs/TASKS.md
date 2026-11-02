# Task backlog

## P01

- [ ] Pin Node, pnpm, TypeScript, Next, grammY and SDK versions.
- [ ] Create apps/packages workspace with strict config.
- [ ] Add migrations, seed settings, disposable DB and RLS tests.
- [ ] Add structured redacted logger, correlation IDs, health checks and live read-only provider checks.

## P02

- [ ] Implement GET-only Partner adapter with tolerant Zod parsing.
- [ ] Resolve pagination, errors, idempotency, order lookup, resale and white-label questions.
- [ ] Sync catalog/balance without overwriting store price; manual sellability gate.

## P03-P04

- [ ] Bot menu/catalog/order/support, update dedupe, one-time customer link.
- [ ] Website public catalog and checkout shell without cost/secrets.
- [ ] Pin payOS SDK/docs; implement signed webhook, amount/order checks, dedupe and reconciliation against the real payOS API only after the phase gate; payOS has no sandbox.
- [ ] Decide Stars phase separately; retain in-bot payOS digital QR block.

## P05-P07

- [ ] Implement lease/CAS worker and stable partner_ref.
- [ ] Implement reconciliation/manual review; never blind retry supplier POST.
- [ ] Encrypt fulfillment and retry delivery independently.
- [ ] Add admin pages, reports, audit, alerts, concurrency/security/deployment drills.
