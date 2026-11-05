# Orders route

The real browser run `tests/browser/orders-isolated.mjs` used a disposable PostgreSQL schema, the normal Supabase verifier and the real Next/API stack. It seeded 31 temporary orders, then exercised first load, amount/date sort, keyboard activation, server pagination, search, status tabs, detail loading, reload, and a 503 retry. All action checks passed as `TEST_ONLY`; no public records were written. The live runtime smoke is covered by `operational-routes-real`.

The API regression verifies whitelisted sort/direction and status filtering before `LIMIT/OFFSET`. Request IDs, status, timing and counts are in the ignored evidence JSON. No polling was observed.
