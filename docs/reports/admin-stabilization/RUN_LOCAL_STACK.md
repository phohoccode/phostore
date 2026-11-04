# RUN LOCAL STACK

Commands below assume PowerShell at the repository root. Do not print `.env` or secret values.

## Prepare configuration

```powershell
Copy-Item .env.example .env
# Fill local DATABASE_URL, Supabase server settings, and a random 32-byte session key in .env.
# Keep SALES_ENABLED, LIVE_PURCHASE_ENABLED, PAYOS_LIVE_ENABLED and BOT_QR_CHECKOUT_ENABLED false.
```

## PostgreSQL

```powershell
docker compose -f compose.yml up -d postgres
pnpm db:migrate
```

`compose.yml` maps PostgreSQL to `127.0.0.1:54329`. The API, worker and bot read the single `DATABASE_URL`; there is no local-database fallback.

## API and Admin

Open separate terminals:

```powershell
pnpm dev:api
pnpm dev:admin
```

The API listens on `127.0.0.1:3001`; Admin listens on `http://localhost:3000`. Check readiness without exposing configuration:

```powershell
Invoke-WebRequest http://127.0.0.1:3001/health
Invoke-WebRequest http://localhost:3000/login
```

## Optional worker/bot

```powershell
pnpm dev:worker
# Enable the bot only after operator review and approved Telegram configuration:
pnpm dev:bot
```

Do not enable live payment, supplier purchase, Telegram broadcast or remote migrations during QA. For reproducible local checks run `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` and the Admin test/build commands.
