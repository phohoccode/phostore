# VPS runtime and migration acceptance — 2026-11-12

## Current disposition

**Incomplete / NO-GO live.** The user set a 5,000 VND test limit and selected the cheapest product, then requested skipping the SSH/recipient-information step. No VPS access, actual runtime container inspection, backup verification, migration, production deployment or live order was performed. The goal is not marked complete. No product/recipient is inferred, and no goods or credentials are printed.

The `.env.production` target is a **configured reference**, not proof of the database used by VPS containers or the user's SQL Editor project. Current read-only reference evidence is [runtime-configured-reference.json](evidence/runtime-configured-reference.json).

| Requirement                                                    | Evidence now                                                                                                                                                                                                                                 | Remaining proof                                                                                                                                                  |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verify Bot/API/Worker/Admin runtime DB vs SQL Editor           | Source maps all four to injected DATABASE_URL. Reference endpoint fingerprint `8178c40082f3cefb`; prior configured fingerprint `41d18091a392ff88`; TLS true.                                                                                 | Run read-only probe in every actual container; record container image IDs and compare fingerprints/ledger against the intended SQL Editor project. Not executed. |
| Apply missing migrations in order after checksum/backup review | Reference native ledger has 30 rows through 0031; no app ledger. Source has no 0017, so this is not itself a ledger gap. Pending source migrations are 0032–0036. Native statement digests do not equal whole-file bytes and require review. | Actual target identity, reviewed native SQL evidence, backup/keys/restore evidence and approved maintenance deployment. No mutation performed.                   |
| Accept Bot/Admin/order/QR/webhook/worker                       | Earlier 449 package tests and 12 combined fixture cases remain isolated evidence. New migration/deployment tests PASS 17/17.                                                                                                                 | Actual deployed Bot/QR, Admin authentication/Overview/Orders, signed webhook and worker readiness. Not executed.                                                 |
| One approved live order to complete delivery                   | Limit 5,000 VND and cheapest-product preference recorded.                                                                                                                                                                                    | Actual target, eligible SKU/quantity/recipient and approved checkout/payment; no live order created.                                                             |
| Add missing supplier formats from evidence                     | Existing confirmed text envelopes and format matrix retained; no parser invented.                                                                                                                                                            | Permitted real samples or confirmed Partner contract for native files/links/async lookup. Not supplied.                                                          |

## New safeguards and reproducible checks

- `deploy/migrations.mjs` refuses `MIGRATION_NATIVE_LEDGER_REVIEW_REQUIRED` when app history is empty/missing and native Supabase history exists. Before the fix, regression tests showed the planner treating native history as a fresh application DB, potentially planning already-applied SQL again.
- `deploy/native-ledger.mjs` and `adopt-supabase-ledger.mjs` require a complete ordered applied prefix with matching version/name and actual native SQL/hash evidence. Only verified rows are adopted; later source migrations remain pending. Matching version numbers alone cannot silently manufacture source checksums. Exact-byte mismatches require operator review; they do not automatically establish semantic schema drift. Apply validates inside one transaction after acquiring the shared migration advisory lock and a native-history SHARE lock, with a five-second lock timeout. This removes the stale-preflight window; existing valid app history is preserved.
- `deploy/runtime-db-audit.mjs` uses only the injected DATABASE_URL and READ ONLY transactions. It reports password-free endpoint fingerprints, live connection identity/TLS, application/native ledger evidence, allocator, queue aggregates and per-role readiness. No provider calls or writes occur. Newly built Docker targets include these tools in all four images; the images were not rebuilt/deployed during this continuation.
- Two stale deployment-test assumptions were corrected: restoring the damaged 0027 checksum rather than the newest migration checksum, and validating the current host-proxy Compose layout with API/Admin loopback ports instead of a removed in-stack nginx service.

Checks completed:

```text
node --test tests/deploy/native-ledger.test.mjs tests/deploy/operator.test.mjs
17 tests; 17 pass; 0 fail
pnpm typecheck                         PASS
pnpm lint                              PASS
git diff --check                       PASS
node --check deploy/adopt-supabase-ledger.mjs   PASS
node --check deploy/runtime-db-audit.mjs       PASS
changed-file Prettier checks            PASS
```

The runtime reference probe ran with Node's explicit `.env.production` loading and the repository CA. It established: app ledger absent, 30 native rows, no resolvable allocator, no purchase/delivery jobs (catalog aggregates only). The separate read-only schema probe still reports missing post-0031 columns and Admin reads fail with 42703. TLS verification was not disabled. No native statements or DSN were written into the evidence file, only hashes/counts/statuses.

The added adoption tests cover applied-prefix boundaries, no-write planning, lock-before-validation ordering, a native SQL change after a successful preflight, existing-ledger divergence and rollback failure preserving the originating error. These transaction paths use a scripted client; the probe/planner tests additionally use a real isolated local PostgreSQL schema. No production adoption or migration is implied by the passing tests.

### Native SQL review update

The refreshed reference probe at `2026-11-11T19:08:30.493Z` reports **30/30 `statementBytesMatch=true`**. Every recorded native statement matches the corresponding source bytes in order, allowing only whitespace and semicolons at statement boundaries. It does not normalize literals, comments, case or internal whitespace. This explains the raw joined-statement/full-file digest differences as framing differences for this reference, rather than evidence of changed SQL content. The comparison is review evidence, not an SQL parser, proof of the currently materialized schema, actual VPS identity, backup evidence or permission to write. Adoption can use this exact statement-boundary evidence only together with the source file's own manifest SHA-256; no checksums were replaced. Docker contexts available locally are Windows/Docker Desktop endpoints, not a remote VPS context.

The actual adoption CLI then ran against that configured reference with no `--apply`: [read-only ledger plan](evidence/ledger-plan-configured-reference.json) returns `ready_to_adopt`, `count=30`, and pending 0032–0036. Thus the reference's recorded-SQL review gate now passes; actual VPS/SQL Editor target comparison and backup/restore evidence remain missing. This is not a completed adoption, migration, deployment or acceptance test. The normal migration planner continues to refuse missing app history until adoption is deliberately applied on the verified target.

## Resuming actual VPS work

Use the same `dc` wrapper/environment/overrides already used by the deployment; do not substitute a new env file or restart unrelated services. Under the existing deployment controls, run:

```bash
for service in api admin worker bot; do
  dc exec -T "$service" node deploy/runtime-db-audit.mjs --service="$service"
done
```

If old images lack the script, stage only the reviewed read-only probe in the intended container or rebuild through the approved deployment path. Record actual container/image identities before comparing outputs. Never paste `docker inspect` raw environment, expanded Compose config, DSN or keys into tickets. Compare `endpointFingerprint`, database and role fingerprints, actual migration sets, TLS and readiness; equal endpoint labels alone do not prove a whole deployment healthy.

Before applying anything, resolve native ledger/checksum review and produce backup+matching historical key+restore evidence. Then use the [deployment runbook](../../deploy/README_VPS.md) and [purchase recovery runbook](../runbooks/PURCHASE_FULFILLMENT_RECOVERY.md). Do not run `pnpm db:migrate` against Supabase, set `--backup-confirmed` without evidence, copy source hashes into history based only on version names, or reset data. Keep this acceptance record incomplete until every required remote/live outcome is actually verified.
