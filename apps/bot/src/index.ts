import { loadEnvFile, parseEnv } from '@sumistore/config';
import { runBot } from './bot.js';
loadEnvFile();
const env = parseEnv();
try {
  await runBot({
    token: env.TELEGRAM_BOT_TOKEN ?? '',
    pollingEnabled: env.BOT_POLLING_ENABLED,
    updateMode: env.TELEGRAM_UPDATE_MODE,
    ...(env.TELEGRAM_WEBHOOK_URL ? { webhookUrl: env.TELEGRAM_WEBHOOK_URL } : {}),
  });
} catch {
  console.error(
    JSON.stringify({
      service: 'bot',
      status: 'startup_failed',
      reason: 'Check polling mode, webhook state and credentials locally',
    }),
  );
  process.exitCode = 1;
}
