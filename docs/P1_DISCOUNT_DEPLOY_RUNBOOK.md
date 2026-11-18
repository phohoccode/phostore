# P1 discount deploy and rollback

1. Apply migrations through `0060_discount_codes.sql` using the existing migration runner and the single configured `DATABASE_URL`.
2. Set `DISCOUNT_MINIMUM_PAYMENT_VND` in the API environment to the verified merchant minimum (positive integer VND). For example, `DISCOUNT_MINIMUM_PAYMENT_VND=2000` only if 2000 VND is the verified policy. Restart the API, or recreate its Docker container after changing `.env`. This env takes precedence over `settings.discount_payment_policy.minimumPaymentVnd`; blank/unset env falls back to DB. Invalid nonblank env fails closed with `DISCOUNTS_UNAVAILABLE`. No DB setting is required when the env is valid.
3. Deploy API, payments package and Admin BFF together. Restart API/worker so all processes use the same migration level.
4. Create a disabled PRIVATE test code in Admin, run a test checkout in the approved payOS sandbox, verify amount, reservation and webhook replay, then activate production rules.
5. To roll back application code, deactivate discount codes in Admin. Keep the migration and historical order snapshots; do not delete reservations or rewrite totals. Resolve any payment review cases using the existing reconciliation runbook.
