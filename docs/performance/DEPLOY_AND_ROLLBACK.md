# Performance release deployment and rollback

This is an operator procedure for a reviewed immutable release. It has not been
executed against the VPS from this checkout. Keep the private VPS
`compose.shared-proxy.yml`, verified Supabase CA override and any reviewed
keyring override. Do not restart Docker or the shared proxy and do not run a
production FULL sync as a smoke test.

## Preflight

```bash
cd /opt/sumistore
git status --short
git checkout --detach REVIEWED_RELEASE
export SUMISTORE_RELEASE="$(git rev-parse --short=12 HEAD)"
export SUMISTORE_ENV_FILE=/etc/sumistore/production.env
export SUPABASE_CA_HOST_FILE=/etc/sumistore/prod-ca-2021.crt

dc() {
  local keyring_override=()
  if [ -n "${FULFILLMENT_KEYRING_HOST_FILE:-}" ]; then
    keyring_override=(-f deploy/compose.keyring.yml)
  fi
  docker compose --env-file "$SUMISTORE_ENV_FILE" \
    -f compose.production.yml -f compose.shared-proxy.yml \
    -f deploy/compose.supabase-ca.yml "${keyring_override[@]}" --profile bot "$@"
}
dc config --quiet
dc ps
dc build api admin worker bot
```

Inspect only allowlisted variables inside containers; never print the expanded
Compose configuration or `DATABASE_URL`:

Export the existing `FULFILLMENT_KEYRING_HOST_FILE` host path when the deployment
uses that override, and keep `FULFILLMENT_KEYRING_FILE` set to the mounted
container path in the private env file. Preserve any additional existing
deployment overrides in `dc`; do not replace historical key material.

```bash
for service in api admin worker bot; do
  printf '%s: ' "$service"
  dc exec -T "$service" node -e 'const k=["APP_ENV","NODE_ENV","SUPPLIER_DATA_MAX_AGE_SECONDS","MIN_GROSS_MARGIN_BPS","COST_INCREASE_HALT_BPS","BOT_POLLING_ENABLED"]; console.log(JSON.stringify(Object.fromEntries(k.map(x=>[x,process.env[x]??"unset"]))))'
done
```

Confirm the CA file exists and is readable by the container without displaying
its contents. `deploy/compose.supabase-ca.yml` must show a read-only mount at
`/run/secrets/supabase-root.crt` for all four services. The base Compose keeps a
single `DATABASE_URL`; verified TLS must remain enabled.

## Migration 0029

Migration `0029_catalog_approval_lookup.sql` adds a partial index used by the
catalog title/description approval gate. It is additive and no previous
migration was edited. First obtain a managed-DB backup/PITR point and inspect the
read-only plan. For a large production `audit_logs`, create the identical index
outside a transaction during an approved low-write window:

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS audit_logs_store_product_approval_idx
  ON public.audit_logs(aggregate_id)
  WHERE action = 'STORE_PRODUCT_UPDATED';

SELECT c.relname, i.indisvalid, pg_get_indexdef(i.indexrelid)
FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
WHERE c.relname='audit_logs_store_product_approval_idx';
```

Use the repository's production migration plan/apply guardrails after review:

```bash
ops() {
  local keyring_mount=()
  if [ -n "${FULFILLMENT_KEYRING_HOST_FILE:-}" ]; then
    keyring_mount=(--mount "type=bind,src=$FULFILLMENT_KEYRING_HOST_FILE,dst=/run/secrets/fulfillment-keyring.json,readonly")
  fi
  docker run --rm --env-file "$SUMISTORE_ENV_FILE" -e ENV_FILE=/dev/null \
    --mount "type=bind,src=$SUPABASE_CA_HOST_FILE,dst=/run/secrets/supabase-root.crt,readonly" \
    "${keyring_mount[@]}" \
    "${SUMISTORE_IMAGE_PREFIX:-sumistore}-api:$SUMISTORE_RELEASE" node "$@"
}
ops deploy/migrate.mjs --expected-host=REVIEWED_DB_HOST --expected-database=REVIEWED_DB_NAME
ops deploy/migrate.mjs --apply --backup-confirmed \
  --expected-host=REVIEWED_DB_HOST --expected-database=REVIEWED_DB_NAME
```

If the concurrent index was created first, the ledger migration's
`CREATE INDEX IF NOT EXISTS` is a no-op and records the migration. Do not run
`pnpm db:migrate` against Supabase; it is local-only. If the index build cannot
finish safely, stop before application recreation and leave the release
unchanged.

## Recreate and verify

```bash
dc up -d --no-deps api admin worker bot
dc ps
dc logs --since=5m --tail=200 api admin worker bot
dc exec -T api node -e "fetch('http://127.0.0.1:3001/ready').then(r=>process.exit(r.ok?0:1))"
dc exec -T admin node -e "fetch('http://127.0.0.1:3000/api/ready').then(r=>process.exit(r.ok?0:1))"
dc exec -T worker node dist/health.js
node deploy/smoke.mjs --base-url="http://127.0.0.1:${SUMISTORE_ADMIN_PORT_HOST}"
```

Confirm logs include safe `durationMs`/correlation summaries, catalog phase
events, `queue.claim` and `queue.handler.end`. For an operator-approved manual
FULL run, correlate `runId` and `jobId` and use the read-only SQL in
`docs/catalog-sync-audit.md`. Verify `SUCCEEDED` only after the durable row has
`completed_at`; inspect `FAILED`, `error_code`, lease and attempts for errors.
Do not interpret an Admin tracking timeout as a failed DB run; query the durable
status first. Do not enable polling, supplier consent, payment or purchase as
part of this release check unless their separate gates are approved.

## Rollback

Rollback code/images and configuration together; never edit migration history,
delete the index blindly, reset data or mutate financial states:

```bash
dc stop -t 60 worker bot
export SUMISTORE_RELEASE=PREVIOUS_REVIEWED_RELEASE
dc config --quiet
dc up -d --no-build --pull never --force-recreate api admin worker
dc ps
node deploy/smoke.mjs --base-url="http://127.0.0.1:${SUMISTORE_ADMIN_PORT_HOST}"
```

Keep migration 0029 applied when rolling back application code; the index is
backward-compatible and removing it would require a separate reviewed change.
Preserve queue attempts, leases and ambiguous provider operations. If migration
application failed after partial work, inspect the ledger and database plan
before retrying; use a forward fix or approved restore, never a checksum reset.
The private shared proxy remains untouched throughout.
