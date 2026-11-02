import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createApi } from './server.js';

loadEnvFile();
const env = parseEnv();
const port = env.API_PORT;
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error('API_PORT must be 1..65535');
const app = createApi({
  ...(env.DATABASE_URL ? { databaseUrl: env.DATABASE_URL } : {}),
  ...(env.TELEGRAM_WEBHOOK_SECRET ? { telegramSecret: env.TELEGRAM_WEBHOOK_SECRET } : {}),
  readyTimeoutMs: env.READY_TIMEOUT_MS,
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void app.close();
  });
try {
  await app.listen({ port, host: env.API_HOST });
} catch {
  app.log.error('API startup failed');
  process.exitCode = 1;
}
