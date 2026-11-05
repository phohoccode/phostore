# Run local stack

1. Start Docker PostgreSQL on the configured local port and apply `supabase/migrations` with the repository database migration command.
2. Start the API with `pnpm dev:api`.
3. Start the Admin with `pnpm dev:admin`.
4. Run browser evidence with `node --import tsx tests/browser/operational-routes-real.mjs` or the isolated scripts.

Credentials and secret environment values are loaded from the local `.env` and are never included in reports or traces.
