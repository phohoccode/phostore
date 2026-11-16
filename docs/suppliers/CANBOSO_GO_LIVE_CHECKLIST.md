# CanBoSo Go-Live Checklist

P03 is **NO-GO for live purchase** until separate operator approval.

- Rotate the previously exposed key; configure only a replacement server-side secret.
- Re-check Swagger schema, product requirements, idempotency retention and exact reconciliation support.
- Verify migrations on a local/preview clone, all tests/typecheck/lint/build, and SumiStore regression.
- Complete P04 checkout/input validation and ownership/secure download checks.
- Review wallet balance, shared quotas, Retry-After, unknown/pending alerts and operator procedures.
- Explicitly approve staged database control/supplier/offer activation; environment flag alone is insufficient.
- Start with a small approved cohort, monitor, and disable on mismatch/unknown spikes.
- Roll back application activation without deleting encrypted evidence, purchase identities or cases.

No go-live, remote migration, push or deployment was performed by P03.
