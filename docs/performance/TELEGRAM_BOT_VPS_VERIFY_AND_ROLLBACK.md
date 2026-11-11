# VPS verification and rollback runbook

This is an operator checklist. No deployment, restart or production migration was performed by this audit.

## Verify a reviewed release

Use a clean reviewed checkout and immutable release ID. Inspect the actual Compose files before running commands:

```bash
git status --short
git rev-parse HEAD
export SUMISTORE_RELEASE="$(git rev-parse --short=12 HEAD)"
export SUMISTORE_ENV_FILE=/etc/sumistore/production.env
dc() { docker compose --env-file "$SUMISTORE_ENV_FILE" -f compose.production.yml -f deploy/compose.supabase-ca.yml -f deploy/compose.keyring.yml "$@"; }
dc config --quiet
dc images
```

Confirm the image IDs and source commit for `api`, `bot`, `worker` and `admin`; keep the Supabase CA override mounted read-only and one canonical `DATABASE_URL` per runtime. Never print the expanded Compose configuration or secrets. Keep payment/purchase disabled until the separate financial gates are approved.

After an approved rollout, check without destructive actions:

```bash
dc ps
dc logs --since=10m --tail=200 api bot worker
dc stats --no-stream
dc exec -T api node -e "fetch('http://127.0.0.1:3001/ready').then(r=>process.exit(r.ok?0:1))"
dc exec -T worker node dist/health.js
```

Use a test Telegram bot/account or redacted `update.received`/`update.completed` traces. Compare callback ACK, content completion, DB acquire/query, error and retry rates by correlation ID. Include cold/idle and warm samples; separate client click-to-ingress from server processing and remember that Telegram API completion is not client paint. Watch `docker stats`, restarts, pool saturation, 5xx, 429, payment ambiguity, Worker leases and oldest queue age.

## Safe rollback

Rollback code/images only after checking unfinished/ambiguous work and retaining the current logs. Do not delete volumes, reset migrations, rewrite checksums or manually mutate payment/fulfillment state.

```bash
dc stop -t 60 worker bot
export SUMISTORE_RELEASE=PREVIOUS_REVIEWED_RELEASE_ID
dc config --quiet
dc up -d --no-build --pull never --force-recreate api admin worker
dc ps
node deploy/smoke.mjs --base-url="http://127.0.0.1:${SUMISTORE_ADMIN_PORT_HOST}"
```

Keep Bot polling and sales disabled until readiness, logs, DB pool and smoke checks are clean. If the change needs a schema correction, use the reviewed forward-fix/restore plan; never roll back database history by deleting or truncating data. The production environment, image digest and Supabase state remain unverified from this workstation.
