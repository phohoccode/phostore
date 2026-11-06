import { Bot, GrammyError, InlineKeyboard, type Context } from 'grammy';
import { setTimeout as delay } from 'node:timers/promises';
import type { CustomerReadRepository } from '@sumistore/customer';
import { createPreview, updateHash } from '@sumistore/customer';
import * as ui from './presenters.js';
import { telegramCall, UserRateLimit } from './reliability.js';
import type { PaymentEngine } from '@sumistore/payments';
import { checkoutButton, showPayment, paymentCaption, paymentKeyboard } from './payments.js';

export type BotRuntimeOptions = {
  token: string;
  pollingEnabled: boolean;
  updateMode: 'polling' | 'webhook';
  webhookUrl?: string;
  testMode?: boolean;
  testUserIds?: string[];
  repository?: CustomerReadRepository;
  content?: ui.StoreContent;
  reply?: (ctx: Context, text: string) => Promise<unknown>;
  acquirePolling?: () => Promise<() => Promise<void>>;
  rateLimit?: UserRateLimit;
  payments?: PaymentEngine;
};
export type BotRuntime = { bot: Bot; startPolling: () => Promise<void>; stopPolling: () => void };
export const defaultContent: ui.StoreContent = {
  name: 'Cửa hàng',
  support: 'Liên hệ quản trị cửa hàng để được hỗ trợ. Thông tin liên hệ đang được cập nhật.',
  terms:
    'Chỉ chọn sản phẩm phù hợp nhu cầu và đọc kỹ mô tả, thời hạn sử dụng, điều kiện bảo hành. Không chia sẻ thông tin tài khoản nhạy cảm. Chính sách xử lý lỗi và hoàn tiền được hỗ trợ xem xét theo từng đơn; không cam kết hoàn tiền tự động.',
};
const callbacks =
  /^(home|orders|support|help|terms|paysupport|cats:([1-9][0-9]{0,4})|list:(all|c[A-Za-z0-9_-]{18}):([1-9][0-9]{0,4})|detail:p[A-Za-z0-9_-]{18}|preview:p[A-Za-z0-9_-]{18}:([1-9]|10)|buy:p[A-Za-z0-9_-]{18}:[A-Za-z0-9_-]{11}|pay(check|cancel):[A-Za-z0-9_-]{24})$/;
async function render(
  ctx: Context,
  screen: ui.Screen,
  reply?: BotRuntimeOptions['reply'],
): Promise<void> {
  if (reply) {
    await reply(ctx, screen.text);
    return;
  }
  if (ctx.callbackQuery?.message) {
    try {
      await telegramCall(() =>
        ctx.editMessageText(screen.text, {
          reply_markup: screen.keyboard,
          link_preview_options: { is_disabled: true },
        }),
      );
      return;
    } catch (error) {
      if (
        error instanceof GrammyError &&
        error.error_code === 400 &&
        error.description.includes('message is not modified')
      )
        return;
      if (!(error instanceof GrammyError && error.error_code === 400)) throw error;
    }
  }
  await telegramCall(() =>
    ctx.reply(screen.text, {
      reply_markup: screen.keyboard,
      link_preview_options: { is_disabled: true },
    }),
  );
}
async function acknowledge(ctx: Context): Promise<void> {
  if (ctx.callbackQuery) await telegramCall(() => ctx.answerCallbackQuery()).catch(() => {});
}
export function createBot(options: BotRuntimeOptions): BotRuntime {
  if (!options.token) throw new Error('TELEGRAM_BOT_TOKEN is required');
  if (options.pollingEnabled && options.updateMode === 'webhook')
    throw new Error('Polling and webhook mode cannot be enabled together');
  if (options.updateMode === 'webhook' && !options.webhookUrl)
    throw new Error('TELEGRAM_WEBHOOK_URL is required for webhook mode');
  const bot = new Bot(options.token, { client: { timeoutSeconds: 35 } });
  const content = options.content ?? defaultContent;
  const rate = options.rateLimit ?? new UserRateLimit();
  const allowed = new Set(options.testUserIds ?? []);
  if (
    options.payments?.enabled &&
    options.payments.paymentMode === 'TEST' &&
    (!options.testMode || !allowed.size)
  )
    throw new Error('PAYMENT_TEST_GATE_REQUIRED');
  const show = (ctx: Context, s: ui.Screen) => render(ctx, s, options.reply);
  bot.use(async (ctx, next) => {
    if (options.testMode && !allowed.has(String(ctx.from?.id ?? ''))) return;
    if (!ctx.from || ctx.from.is_bot) return;
    if (ctx.chat?.type !== 'private') {
      if (!options.testMode) {
        await acknowledge(ctx);
        await show(ctx, {
          text: 'Vui lòng mở cuộc trò chuyện riêng với bot để xem sản phẩm và đơn hàng.',
          keyboard: new InlineKeyboard(),
        });
      }
      return;
    }
    await acknowledge(ctx);
    if (!rate.allow(String(ctx.from.id))) return;
    try {
      if (!options.repository) throw new Error('customer_repository_required');
      const claimed = await options.repository.claimUpdate(
        ctx.update.update_id,
        updateHash(ctx.update),
      );
      if (!claimed) return;
      await next();
    } catch {
      await show(ctx, ui.errorScreen()).catch(() => {});
    }
  });
  const catalog = async (ctx: Context, page = 1) => {
    if (!options.repository) {
      await show(ctx, ui.errorScreen());
      return;
    }
    const items = await options.repository.categories();
    if (items.length === 0) {
      const all = await options.repository.products(null, 1);
      await show(ctx, all.total ? ui.products(all) : ui.empty());
      return;
    }
    await show(ctx, ui.categories(items, page));
  };
  const myOrders = async (ctx: Context) => {
    if (!options.repository) {
      await show(ctx, ui.errorScreen());
      return;
    }
    await show(ctx, ui.orders(await options.repository.orders(String(ctx.from!.id))));
  };
  bot.command('start', async (ctx) => {
    await options.repository?.ensureCustomer(String(ctx.from!.id));
    await show(ctx, ui.home(content));
  });
  bot.command('products', (ctx) => catalog(ctx));
  bot.command('orders', (ctx) => myOrders(ctx));
  bot.command('help', (ctx) =>
    show(
      ctx,
      ui.help(options.payments?.enabled === true && options.payments.paymentMode === 'TEST'),
    ),
  );
  bot.command('support', (ctx) => show(ctx, ui.support(content)));
  bot.command('terms', (ctx) => show(ctx, ui.terms(content)));
  bot.command('paysupport', (ctx) => show(ctx, ui.support(content, true)));
  bot.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data;
    if (Buffer.byteLength(data, 'utf8') > 64 || !callbacks.test(data)) {
      await show(ctx, ui.unavailable());
      return;
    }
    if (data === 'home') {
      await show(ctx, ui.home(content));
      return;
    }
    if (data === 'orders') {
      await myOrders(ctx);
      return;
    }
    if (data === 'support' || data === 'help' || data === 'terms' || data === 'paysupport') {
      await show(
        ctx,
        data === 'help'
          ? ui.help(options.payments?.enabled === true && options.payments.paymentMode === 'TEST')
          : data === 'terms'
            ? ui.terms(content)
            : ui.support(content, data === 'paysupport'),
      );
      return;
    }
    const [action, id, page] = data.split(':');
    if (action === 'buy' || action === 'paycheck' || action === 'paycancel') {
      if (!options.payments?.enabled) {
        await show(ctx, { text: 'Thanh toán chưa được kích hoạt.', keyboard: ui.navigation() });
        return;
      }
      const owner = String(ctx.from.id);
      try {
        const view =
          action === 'buy'
            ? await options.payments.checkout(id!, owner, page!)
            : action === 'paycheck'
              ? await options.payments.check(id!, owner)
              : await options.payments.cancel(id!, owner);
        await showPayment(ctx, options.payments, view);
      } catch {
        await show(ctx, {
          text: 'Chưa thể xử lý thanh toán. Dùng /orders hoặc /support để kiểm tra đơn trước khi thử lại.',
          keyboard: ui.navigation(),
        });
      }
      return;
    }
    if (action === 'cats') {
      await catalog(ctx, Number(id));
      return;
    }
    if (!options.repository) {
      await show(ctx, ui.errorScreen());
      return;
    }
    if (action === 'list') {
      await show(
        ctx,
        ui.products(await options.repository.products(id === 'all' ? null : id!, Number(page))),
      );
      return;
    }
    const product = await options.repository.product(id!);
    if (!product) {
      await show(ctx, ui.unavailable());
      return;
    }
    if (action === 'detail') {
      await show(ctx, ui.detail(product));
      return;
    }
    const preview = createPreview(product, Number(page));
    const screen = preview
      ? ui.preview(preview, Boolean(options.payments?.enabled))
      : ui.unavailable();
    if (preview && options.payments?.enabled) {
      screen.keyboard = checkoutButton(product.id, options.payments.paymentMode);
      if (options.payments.paymentMode === 'LIVE')
        screen.text = `${preview.title}\nSố lượng: ${preview.quantity}\nTổng: ${ui.vnd(preview.totalVnd)}\nChọn thanh toán để tạo mã QR payOS. Giá và tồn kho sẽ được kiểm tra lại.`;
    }
    await show(ctx, screen);
  });
  bot.on('callback_query', (ctx) => show(ctx, ui.unavailable()));
  let controller: AbortController | undefined;
  let running = false;
  return {
    bot,
    startPolling: async () => {
      if (!options.pollingEnabled) throw new Error('BOT_POLLING_ENABLED=false');
      if (options.updateMode !== 'polling')
        throw new Error('Polling requires TELEGRAM_UPDATE_MODE=polling');
      if (!options.repository || !options.acquirePolling)
        throw new Error('Polling requires database repository and consumer lock');
      if (running) throw new Error('Polling is already running');
      running = true;
      let release: (() => Promise<void>) | undefined;
      try {
        release = await options.acquirePolling?.();
        await bot.init();
        const webhook = await bot.api.getWebhookInfo();
        if (webhook.url) throw new Error('Telegram webhook is active; refusing to start polling');
        controller = new AbortController();
        let offset: number | undefined;
        let failures = 0;
        console.log(
          JSON.stringify({
            service: 'bot',
            status: options.testMode ? 'polling_test_mode' : 'polling',
          }),
        );
        while (!controller.signal.aborted) {
          try {
            if (options.payments?.enabled) {
              await options.payments.expireDue();
              await options.payments.drain();
              await options.payments.notifications(async (user, view) => {
                if (!options.testMode || allowed.has(user))
                  await bot.api.sendMessage(Number(user), paymentCaption(view), {
                    reply_markup: paymentKeyboard(view),
                  });
              });
            }
            const updates = await bot.api.getUpdates({
              timeout: 25,
              allowed_updates: ['message', 'callback_query'],
              ...(offset === undefined ? {} : { offset }),
            });
            failures = 0;
            for (const update of updates) {
              if (controller.signal.aborted) break;
              await bot.handleUpdate(update);
              offset = update.update_id + 1;
            }
          } catch (error) {
            if (controller.signal.aborted) break;
            if (error instanceof GrammyError && [401, 403, 409].includes(error.error_code))
              throw new Error('Telegram polling authorization or consumer conflict');
            if (++failures > 3) throw new Error('Telegram polling unavailable');
            await delay(1000 * failures, undefined, { signal: controller.signal }).catch(() => {});
          }
        }
      } finally {
        running = false;
        await release?.();
      }
    },
    stopPolling: () => controller?.abort(),
  };
}
export async function runBot(options: BotRuntimeOptions): Promise<void> {
  if (!options.pollingEnabled) {
    console.log(
      JSON.stringify({ service: 'bot', status: 'disabled', reason: 'BOT_POLLING_ENABLED=false' }),
    );
    return;
  }
  const runtime = createBot(options),
    stop = () => runtime.stopPolling();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await runtime.startPolling();
  } finally {
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}
