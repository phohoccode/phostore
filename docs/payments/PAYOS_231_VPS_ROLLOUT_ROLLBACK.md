# payOS 231 VPS rollout and rollback

This runbook is planning only. It was not executed.

1. Freeze checkout writes or enable the existing maintenance gate. Do not delete rows, reset the sequence, or change historical payment states.
2. From each API, Bot, and Worker runtime record only safe fingerprints for the database target, PayOS channel, and SDK version. Confirm the intended shared Supabase target and merchant fingerprint match. Never print a raw URL or secret.
3. Run [scripts/payos-231-read-only.mts](../../scripts/payos-231-read-only.mts) with `--metadata-only`, then the full SELECT-only audit. Review order code `1000000001`, sequence/max gap, local binding, event history, and orphan rows. Use `--remote` only for this incident code and only for the signed GET.
4. Review the production read-only migration plan first, including **all** pending files and unchanged historical checksums. Use the existing `deploy/migrate.mjs` target/backup/TLS guards, as described in [README_VPS](../../deploy/README_VPS.md), not local `pnpm db:migrate`. Apply `0032_payos_order_code_authority.sql` only in the approved window while **all old and new checkout writers** are quiesced. It locks payment tables briefly and never lowers the sequence.
5. Deploy the API/payment package. Confirm readiness and inspect `payment.code.reserved`, `payos.create.requested/failed`, `payos.get.completed`, and `payment.reconcile.result`. A 231 must produce one intent/code and a bounded review path.
6. Deploy one Bot consumer and one Worker build. Verify the Telegram polling advisory lock, shared database, merchant fingerprint, and purchase-job dedupe before scaling.
7. Enable checkout gradually. A GET PAID without a verified webhook must suppress QR and replacement checkout; it must not enqueue purchase.

## Read-only plan and migration gates

From the reviewed release's existing ops environment, with real values passed privately rather than logged:

```sh
# Planning only: omitting --apply is mandatory for the audit phase.
node deploy/migrate.mjs --expected-host=<reviewed-host> --expected-database=<reviewed-database>
```

The runner enforces APP_ENV=production, exact target, public schema, TLS, and a session connection (never port 6543 transaction pooling). Reuse canonical DATABASE_URL and configured CA; no TLS bypass or new proxy/flag is required. The optional audit TypeScript script runs from a source checkout with tsx installed; an ops image without sources can run the SELECT block in the audit document through a read-only session instead. Do not expose production.env values or store them in Git.

Before apply require a verified backup/PITR and matching encryption/config backups, migration history/checksums in order, no crossed bindings, sufficient safe-number headroom, and grants for the existing trusted runtime role to use the sequence/authority function. `NOT VALID` FK/check constraints preserve legacy rows but do not certify historical integrity: inspect aggregate violations before considering a later reviewed validation. Do not silently rewrite legacy rows to make validation pass. Lock timeout is 3 seconds, statement timeout 30 seconds; a lock failure rolls back and stops the rollout. Do not repeatedly run apply while writers are active.

Only after explicit deployment authorization, use the existing runner's `--apply --backup-confirmed` with the exact reviewed target. This task has not run that command. First allocation registers the merchant per mode; review its hash before enabling additional runtimes. Check that migration's recorded checksum matches this release.

## Shared authority policy and historical collisions

Every runtime using this payOS merchant/channel must allocate through **this same authority DB**. `payos_code_authority` rejects another merchant within the same mode in that DB; it cannot coordinate a separate database. Do not start Local/VPS/another service against another DB with the same merchant. A future multi-DB setup must route allocation/reservation and binding through one shared authority or obtain a provider-verified disjoint namespace before launch. This release deliberately supplies no guessed prefix or automatic remap.

The historical code 1000000001 is read-only/manual review. Remote EXPIRED/amountPaid=0 plus equal amount still does not prove it belonged to the current intent. Never attach that ID, fabricate its QR, increment its code, mark PAID, or trigger fulfillment based only on this audit. Preserve historical codes so delayed webhooks remain attributable. An unproven remote identity or missing QR stays `NEEDS_MANUAL_RECONCILIATION` until an operator reviews authenticated evidence. Any later replacement/refund policy needs its own reviewed atomic procedure; this patch does not bypass uncertainty.

## Observe and stop conditions

Require one reservation and at most one create per intent; code 231 should log `PAYOS_ALREADY_EXISTS`, then bounded `payos.get.completed` and `payment.reconcile.result`. Checkout and bot stages must agree on link created/reused, unknown, reconciliation required, or verified receipt. Monitor unknown/review age, attempts (never >3), 401/403, 429/timeouts, duplicate/crossed binding errors, sequence exhaustion, webhook signature failures, and duplicate purchase/delivery indicators. No raw QR, checkout URL, buyer content, exception object, API/checksum key, Telegram token, or database URL may appear in logs.

Stop enabling sales for authority/identity mismatch, any PAID capture without a verified webhook, duplicate job/delivery, unexpected new POST on repeated callback, or migration/checksum/TLS failure. Keep incoming verified webhook processing available on the compatible release, and retain evidence; do not resolve uncertainty by replaying purchases.

## Rollback

Stop new checkout writes and retain the additive migration/sequence. Before reverting to old application code, keep sales disabled: old code lacks the new 231/ownership/unknown-expiry guards even if it can read the schema. Prefer a compatible forward fix for existing unknown/review intents. Preserve all unfinished jobs, audit, encryption keys and captured PAID/DELIVERED/REFUNDED history. Do not delete columns/constraints/migration records, rewind sequences, `down -v`, reset/seed, clear inboxes, or manually force financial states. A failed transactional migration leaves the previous schema intact; review its failure before an approved retry. No rollback was executed.

**Release verdict: CONDITIONAL GO for review; NO-GO for automatic VPS deployment.** Offline gates pass. Conditions before release are the actual VPS database/merchant metadata and migration preflight, backup and role review, a quiesced writer window, and explicit rollout authorization. Live delivery/transactions and production soak are untested. No push, deployment, restart, or production write was performed.
