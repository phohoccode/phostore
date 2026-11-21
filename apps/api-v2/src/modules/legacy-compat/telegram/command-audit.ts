import { loadEnvFile, parseEnv } from '@sumistore/config';
loadEnvFile();
const env = parseEnv();
const evidence: unknown[] = [];
if (!env.TELEGRAM_BOT_TOKEN) {
  console.log(JSON.stringify({ status: 'NOT_RUN', reason: 'TELEGRAM_UNCONFIGURED' }));
} else {
  for (const type of [
    'default',
    'all_private_chats',
    'all_group_chats',
    'all_chat_administrators',
  ]) {
    for (const language_code of ['', 'vi', 'en']) {
      try {
        const response = await fetch(
          `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getMyCommands`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ scope: { type }, language_code }),
            signal: AbortSignal.timeout(5000),
          },
        );
        const body = (await response.json()) as {
          ok: boolean;
          result?: Array<{ command: string; description: string }>;
        };
        evidence.push({
          scope: type,
          language: language_code || 'default',
          status: body.ok ? 'READ' : 'FAILED',
          commands: body.ok
            ? body.result?.map((c) => ({ command: c.command, description: c.description }))
            : [],
        });
      } catch {
        evidence.push({ scope: type, language: language_code || 'default', status: 'UNAVAILABLE' });
      }
    }
  }
  console.log(JSON.stringify({ status: 'READ_ONLY', evidence }, null, 2));
}
