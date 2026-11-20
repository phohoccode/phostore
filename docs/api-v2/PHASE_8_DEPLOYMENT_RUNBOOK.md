# Phase 8 — Deployment runbook (prepared, not executed)

This runbook is for a future controlled staging/VPS deployment. No command below was run against production.

## Preflight

1. Confirm the target repository commit and Node 22/PNPM 10.34.5. Run `git status --short` and ensure only the approved commit is deployed.
2. Review `apps/api-v2/Dockerfile` and `apps/api-v2/compose.local.yml`; production Compose/nginx is intentionally not modified.
3. Provision a V2 reader role and optional restricted writer roles with matching host/database/search_path and different usernames. Review RLS/grants from each phase SQL and application permission gates.
4. Apply additive phase SQL manually in staging in order: `phase05-checkout.sql`, `phase06-payments.sql`, `phase07-fulfillment.sql`. Do not run SQL from container startup. Verify schema and indexes, then smoke with test identities.
5. Inject only V2 env variables through the deployment secret mechanism. Keep `API_V2_*_LIVE_ENABLED=false`, payment/fulfillment controls disabled and no supplier/PayOS API key in V2.

## Build and start (staging)

Commands must be adapted to the actual VPS compose/project directory after access is approved:

```powershell
docker build -f apps/api-v2/Dockerfile -t phostore-api-v2:<approved-commit> .
docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges:true --user 100:100 phostore-api-v2:<approved-commit>
```

Use the repository's deployment orchestrator for a long-running service; this document does not invent a production service name or overwrite `compose.production.yml`.

## Verify / rollback

- Verify `/api/v2/health`, `/api/v2/ready`, public catalog and authenticated staging Admin/customer reads. Confirm no V1 route/port changed.
- Watch request error rate, latency, DB pool/admission failures, auth failures, evidence dedupe/review and zero live dispatch counters.
- Roll back by stopping only the V2 service and restoring its previous image/config. Keep V1 container/proxy/routes running. Do not drop DB tables or delete audit/evidence.
- Production Nginx reload, DNS, Compose change, secret rotation and migration production require explicit approval immediately before execution.
