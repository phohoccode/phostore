import { Bot, type Context } from 'grammy';

export type BotRuntimeOptions = {
  token: string;
  pollingEnabled: boolean;
  updateMode: 'polling' | 'webhook';
  webhookUrl?: string;
  reply?: (ctx: Context, text: string) => Promise<unknown>;
};
export type BotRuntime = { bot: Bot; startPolling: () => Promise<void>; stopPolling: () => void };

export function createBot(options: BotRuntimeOptions): BotRuntime {
  if (!options.token) throw new Error('TELEGRAM_BOT_TOKEN is required');
  if (options.pollingEnabled && options.updateMode === 'webhook')
    throw new Error('Polling and webhook mode cannot be enabled together');
  if (options.updateMode === 'webhook' && !options.webhookUrl)
    throw new Error('TELEGRAM_WEBHOOK_URL is required for webhook mode');
  const bot = new Bot(options.token);
  installHandlers(bot, options.reply);
  let pollingController: AbortController | undefined;
  return {
    bot,
    startPolling: async () => {
      if (!options.pollingEnabled) throw new Error('BOT_POLLING_ENABLED=false');
      if (options.updateMode !== 'polling')
        throw new Error('Polling requires TELEGRAM_UPDATE_MODE=polling');
      // Check remote state first. grammY bot.start() calls deleteWebhook internally; P01 never mutates webhook configuration.
      await bot.init();
      const webhook = await bot.api.getWebhookInfo();
      if (webhook.url) throw new Error('Telegram webhook is active; refusing to start polling');
      pollingController = new AbortController();
      let offset: number | undefined;
      console.log(JSON.stringify({ service: 'bot', mode: 'polling' }));
      while (!pollingController.signal.aborted) {
        const updates = await bot.api
          .getUpdates({ timeout: 25, ...(offset === undefined ? {} : { offset }) })
          .catch(() => {
            if (pollingController?.signal.aborted) return [];
            throw new Error('Telegram polling failed; provider details withheld');
          });
        for (const update of updates) {
          if (pollingController.signal.aborted) break;
          await bot.handleUpdate(update);
          offset = update.update_id + 1;
        }
      }
    },
    stopPolling: () => pollingController?.abort(),
  };
}

function installHandlers(bot: Bot, reply?: BotRuntimeOptions['reply']): void {
  bot.command('start', async (ctx: Context) => {
    await (reply
      ? reply(ctx, 'SumiStore foundation is running in P01. Payments and purchases are disabled.')
      : ctx.reply('SumiStore foundation is running in P01. Payments and purchases are disabled.'));
  });
  bot.command('help', async (ctx: Context) => {
    await (reply
      ? reply(ctx, 'Commands: /start and /help. No live transactions are enabled in P01.')
      : ctx.reply('Commands: /start and /help. No live transactions are enabled in P01.'));
  });
}

export async function runBot(options: BotRuntimeOptions): Promise<void> {
  if (!options.pollingEnabled) {
    console.log(
      JSON.stringify({ service: 'bot', status: 'disabled', reason: 'BOT_POLLING_ENABLED=false' }),
    );
    return;
  }
  const runtime = createBot(options);
  const stop = () => runtime.stopPolling();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await runtime.startPolling();
  } finally {
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}
