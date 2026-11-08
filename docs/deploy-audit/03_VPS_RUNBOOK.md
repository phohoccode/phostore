# VPS handoff and rollback

Use the executable commands in [deploy/README_VPS.md](../../deploy/README_VPS.md). No remote command was executed in this task. Default decision remains NO_GO for public deployment until the listed security/target gates close.

1. Resolve/triage F08 and select a reviewed clean release; verify architecture, Docker/Compose, RAM/disk, DB session quotas, firewall and owned DNS. Preserve existing host sites/SSH. Publish only approved SSH and80/443.
2. Obtain verified managed PostgreSQL snapshot/PITR plus matching encryption-key/config backups; rehearse restore in another DB. Preserve unfinished jobs, attempts, ACKs and audit. No reset/seed/checksum rewrite.
3. Populate /etc/sumistore/production.env (0600), outside Git/build context. Confirm DATABASE_URL is the intended external TLS/session connection; Auth URL is separate. Preserve current+historical fulfillment keys readable by UID100. Keep payment/purchase disabled, polling/consent/bootstrap false, maintenance true.
4. Select the canonical Compose plus optional keyring override. Run `config --quiet`; build all4 production targets with a unique release tag. Inspect image IDs, CMD/non-root/artifacts and secret scan. Never publish the QA target.
5. Run configuration-only preflight using the full-env one-shot `ops` helper. Then explicitly opt into read-only DNS/DB TLS/identity/schema checks with exact expected host/database. Failure stops deployment; no auto fallback.
6. Run read-only migration plan. Review every pending SQL file, rights and backup. Only after separate operator approval, run forward `migrate.mjs --apply --backup-confirmed` with the exact target. No implicit startup migration; local `pnpm db:migrate` is not the production command.
7. Start API, then Admin/Worker/ingress with sales disabled. Check readiness, structured logs, Worker capabilities and read-only local smoke. Bot remains stopped/disabled until polling authorization/cutover is reviewed.
8. Install the configurable host HTTP ACME vhost, obtain real certificate, enable TLS vhost, test/reload Nginx and renewal. Verify headers, Secure cookies, owned origins, harmless POST-only webhook route and authenticated browser reload/BFF/P10 with a test identity.
9. Observe restart/reconnect/resource/queue behavior and alerts. Target DB/TLS/restore and private staging acceptance are prerequisites; short local success is not production soak.
10. Only after F01/F02/F06/F07 and independent provider/policy gates close, request separate authorization for each controlled real transaction/delivery test. Enable no live-sale control merely because health is green.

Operate with `dc ps`, bounded `dc logs`, `dc stats --no-stream`, `/ready` and runtime health. Monitor queue age, RECONCILING, DELIVERY_UNCERTAIN/SEND_UNKNOWN, webhook/Auth5xx, TLS/cert expiry, pool saturation, OOM/disk/logs. Never clear uncertainty by blind supplier retry or manual financial state edits.

Update: backup → new immutable release → target/preflight/plan → approved forward migration → drain one Worker/Bot → start new API/Admin/Worker/ingress → readiness/smoke/auth. Proxy re-resolves replaced service IPs. Single-instance interruption is expected.

Rollback: stop/drain consumers, select previous compatible image/config release and the full historical keyring, recreate services and rerun readiness/smoke. Roll back application images, **not** schema history. No `down -v`, volume deletion, reseed, checksum edit or manual PAID/REFUNDED shortcut. An incompatible schema change requires the reviewed restore/forward-fix and reconciliation procedure. A real target rollback and certificate renewal remain NOT_RUN.
