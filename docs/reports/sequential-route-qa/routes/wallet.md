# Wallet route

The live browser smoke authenticated, loaded the supplier wallet and invoked refresh. Evidence: `.qa-artifacts/sequential-route-qa/operational-routes-real/evidence.json`.

The route reads the authenticated `/api/admin/supplier/wallet` snapshot and displays freshness/error state. The provider contract currently supplies no transaction history and no live purchase was attempted. The consented read-only diagnostic command `pnpm --filter @sumistore/sumistore live:read-only -- --live-read-only` returned redacted `ok` summaries for products, categories, balance and orders; no write endpoint was called.