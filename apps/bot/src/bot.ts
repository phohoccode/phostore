import { Bot, GrammyError, InlineKeyboard, type Context } from 'grammy';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import {
  createPerformanceTrace,
  runWithPerformanceTrace,
  performanceSummary,
} from '@sumistore/config';
import type { CustomerReadRepository } from '@sumistore/customer';
import {
  createPreview,
  parseQuantity,
  updateHash,
  type ShoppingDraft,
  type CustomerProduct,
} from '@sumistore/customer';
import * as ui from './presenters.js';
import { NavigationLifecycle, messageIdOf } from './navigation.js';
import { telegramCall, telegramPresentation, UserRateLimit } from './reliability.js';
import { PaymentError, type PaymentEngine } from '@sumistore/payments';
import {
  showPayment,
  confirmCancellation,
  paymentCaption,
  paymentKeyboard,
  paymentEntities,
} from './payments.js';
import { botCommands, BOT_SUPPORT_TEXT, type BotContentValues } from '@sumistore/contracts';

export type BotRuntimeOptions = {
  token: string;
  pollingEnabled: boolean;
  updateMode: 'polling' | 'webhook';
  webhookUrl?: string;
  testMode?: boolean;
  testUserIds?: string[];
  repository?: CustomerReadRepository;
  content?: ui.StoreContent;
  reply?: (ctx: Context, text: string, options?: Record<string, unknown>) => Promise<unknown>;
  acquirePolling?: () => Promise<() => Promise<void>>;
  rateLimit?: UserRateLimit;
  payments?: PaymentEngine;
  orderLinks?: (owner: string, publicCodes: string[]) => Promise<Record<string, string>>;
  loadContent?: () => Promise<BotContentValues>;
  pollingHealth?: (ready: boolean) => Promise<void>;
  confirmCustomerTelegramLink?: (token: string, telegramUserId: string) => Promise<boolean>;
};
export type BotRuntime = { bot: Bot; startPolling: () => Promise<void>; stopPolling: () => void };
type BotTrace = { correlationId: string; outcome: string };
const botTraceContext = new AsyncLocalStorage<string>();
export const defaultContent: ui.StoreContent = {
  name: 'PhoStore',
  support: BOT_SUPPORT_TEXT,
  terms:
    'Chỉ chọn sản phẩm phù hợp nhu cầu và đọc kỹ mô tả, thời hạn sử dụng, điều kiện bảo hành. Không chia sẻ thông tin tài khoản nhạy cảm. Chính sách xử lý lỗi và hoàn tiền được hỗ trợ xem xét theo từng đơn; không cam kết hoàn tiền tự động.',
};
export const BOT_COMMANDS = botCommands();
function updateKind(ctx: Context): 'callback' | 'command' | 'message' | 'update' {
  if (ctx.callbackQuery) return 'callback';
  if (ctx.message?.text?.startsWith('/')) return 'command';
  if (ctx.message) return 'message';
  return 'update';
}
export async function registerMenu(bot: Bot, values: BotContentValues = {}): Promise<void> {
  for (const type of ['default', 'all_private_chats'] as const)
    await telegramCall(() => bot.api.setMyCommands(botCommands(values), { scope: { type } }));
  await telegramCall(() => bot.api.setChatMenuButton({ menu_button: { type: 'commands' } }));
}
const callbacks =
  /^(home|orders(?::[1-9][0-9]{0,4})?|support|help|terms|paysupport|cats:[1-9][0-9]{0,3}|list:(all|c[A-Za-z0-9_-]{18}):[1-9][0-9]{0,3}|(detail|qty):p[A-Za-z0-9_-]{18}|q:[A-Za-z0-9_-]{24}:[1-9][0-9]{0,6}:([1-5]|custom|change|pay)|pay(check|cancel|cancelconfirm|qr):[A-Za-z0-9_-]{24}|ordercancel(?:confirm|keep)?:SS[A-Z0-9]{1,32})$/;
export function isBotCallback(data: string): boolean {
  return (
    Buffer.byteLength(data, 'utf8') <= 64 &&
    (callbacks.test(data) ||
      /^(?:notice:)?(ordercheck|refundrequest|orderopen):SS[A-Z0-9]{1,32}$/.test(data) ||
      /^notice:support$/.test(data))
  );
}

/**
 * A customer-link `/start` must be handled before the normal Telegram profile
 * provisioning middleware. Provisioning first creates a standalone customer
 * for the Bot ID, which then makes the two-sided link look like a conflicting
 * identity owned by another customer.
 */
function isCustomerTelegramLinkCommand(ctx: Context): boolean {
  return (
    ctx.hasCommand(['start', 'menu']) &&
    typeof ctx.match === 'string' &&
    ctx.match.trim().startsWith('link_')
  );
}

async function render(
  ctx: Context,
  screen: ui.Screen,
  navigation: NavigationLifecycle,
  reply?: BotRuntimeOptions['reply'],
  phase?: (event: string, durationMs: number, outcome: string) => void,
): Promise<void> {
  return navigation.serialize(ctx, async () => {
    const startedAt = Date.now();
    let outcome = 'succeeded';
    try {
      const send = async <T>(call: () => Promise<T>): Promise<T> => {
        const sendStartedAt = Date.now();
        try {
          const result = await call();
          phase?.('telegram.send', Date.now() - sendStartedAt, 'succeeded');
          return result;
        } catch (error) {
          phase?.('telegram.send', Date.now() - sendStartedAt, 'failed');
          throw error;
        }
      };
      const messageOptions = {
        reply_markup: screen.replyKeyboard ?? screen.keyboard,
        ...(screen.entities ? { entities: screen.entities } : {}),
        link_preview_options: { is_disabled: true },
      };
      const active = await navigation.active(ctx);
      const callbackMessage = ctx.callbackQuery?.message;
      const callbackMessageId =
        callbackMessage && 'message_id' in callbackMessage
          ? Number(callbackMessage.message_id)
          : undefined;
      const protectedCallback = ctx.callbackQuery?.data?.startsWith('notice:') ?? false;
      const callbackData = ctx.callbackQuery?.data ?? '';
      if (protectedCallback) phase?.('protected_message_skip', 0, 'succeeded');
      if (active && callbackMessageId && callbackMessageId !== active.messageId)
        phase?.('stale_callback', 0, 'succeeded');
      const unknownCallbackCanEdit =
        Boolean(ctx.callbackQuery) &&
        !active &&
        !callbackData.startsWith('cats:') &&
        !/^(?:ordercheck|refundrequest|orderopen|ordercancel(?:confirm|keep)?):/.test(callbackData);
      const canEdit = Boolean(
        !reply &&
        !screen.replyKeyboard &&
        !protectedCallback &&
        ((active &&
          (callbackMessageId === active.messageId || (!ctx.callbackQuery && active.messageId))) ||
          (!active && unknownCallbackCanEdit)) &&
        (!callbackMessage || 'text' in callbackMessage),
      );
      if (canEdit) {
        try {
          const editStartedAt = Date.now();
          if (ctx.callbackQuery?.message) {
            await telegramPresentation(screen.keyboard, (markup) =>
              ctx.editMessageText(screen.text, {
                reply_markup: markup,
                ...(screen.entities ? { entities: screen.entities } : {}),
                link_preview_options: { is_disabled: true },
              }),
            );
          } else {
            await telegramPresentation(screen.keyboard, (markup) =>
              ctx.api.editMessageText(Number(ctx.chat!.id), active!.messageId, screen.text, {
                reply_markup: markup,
                ...(screen.entities ? { entities: screen.entities } : {}),
                link_preview_options: { is_disabled: true },
              }),
            );
          }
          phase?.('navigation.edit', Date.now() - editStartedAt, 'succeeded');
          return;
        } catch (error) {
          phase?.('navigation.edit', 0, 'failed');
          if (
            error instanceof GrammyError &&
            error.error_code === 400 &&
            /message is not modified/i.test(error.description)
          )
            return;
          if (
            error instanceof GrammyError &&
            error.error_code === 400 &&
            /message.*(edit|not found)|no text in the message/i.test(error.description)
          ) {
            if (active) await navigation.clear(ctx, active.messageId);
          } else throw error;
        }
      }
      const result = reply
        ? await send(() => reply(ctx, screen.text, messageOptions))
        : await send(() =>
            screen.replyKeyboard
              ? ctx.reply(screen.text, messageOptions)
              : telegramPresentation(screen.keyboard, (markup) =>
                  ctx.reply(screen.text, {
                    reply_markup: markup,
                    ...(screen.entities ? { entities: screen.entities } : {}),
                    link_preview_options: { is_disabled: true },
                  }),
                ),
          );
      const messageId = messageIdOf(result);
      if (messageId)
        await navigation.replace(
          ctx,
          messageId,
          screen.replyKeyboard ? 'REPLY_HOME' : 'TEXT',
          phase,
        );
    } catch (error) {
      outcome = 'failed';
      throw error;
    } finally {
      phase?.('navigation.render', Date.now() - startedAt, outcome);
    }
  });
}
async function acknowledge(
  ctx: Context,
  phase?: (event: string, durationMs: number, outcome: string) => void,
): Promise<void> {
  if (!ctx.callbackQuery) return;
  const startedAt = Date.now();
  let outcome = 'succeeded';
  await telegramCall(() => ctx.answerCallbackQuery()).catch(() => {
    outcome = 'failed';
  });
  phase?.('telegram.ack', Date.now() - startedAt, outcome);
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
  const traces = new WeakMap<Context, BotTrace>();
  const repository = options.repository
    ? new Proxy(options.repository, {
        get(target, property, receiver) {
          const value = Reflect.get(target, property, receiver);
          if (typeof value !== 'function') return value;
          return async (...args: unknown[]) => {
            const startedAt = Date.now();
            let outcome = 'succeeded';
            try {
              return await Reflect.apply(value, target, args);
            } catch (error) {
              outcome = 'failed';
              throw error;
            } finally {
              // The method name is operational metadata only; arguments and rows stay private.
              console.info(
                JSON.stringify({
                  service: 'bot',
                  event: 'db.repository',
                  method: String(property),
                  outcome,
                  durationMs: Date.now() - startedAt,
                  correlationId: botTraceContext.getStore(),
                }),
              );
            }
          };
        },
      })
    : undefined;
  const navigation = new NavigationLifecycle(repository);
  const drafts = repository?.drafts;
  // Only hashes/times are cached, bounded per process. Repeated callbacks do not write profiles.
  const profiles = new Map<string, { hash: string; checkedAt: number }>();
  if (
    options.payments?.enabled &&
    options.payments.paymentMode === 'TEST' &&
    (!options.testMode || !allowed.size)
  )
    throw new Error('PAYMENT_TEST_GATE_REQUIRED');
  const phaseFor = (ctx: Context) => (event: string, durationMs: number, outcome: string) =>
    console.info(
      JSON.stringify({
        service: 'bot',
        event,
        correlationId: traces.get(ctx)?.correlationId,
        outcome,
        durationMs,
      }),
    );
  const paymentCall = async <T>(
    ctx: Context,
    method: string,
    call: () => Promise<T>,
  ): Promise<T> => {
    const startedAt = Date.now();
    let outcome = 'succeeded';
    try {
      const result = await call();
      if (method === 'checkout' && result && typeof result === 'object' && 'status' in result) {
        const status = String(result.status);
        outcome =
          'checkoutOutcome' in result
            ? String(result.checkoutOutcome)
            : status === 'PENDING'
              ? 'PAYOS_LINK_CREATED'
              : status === 'PAID'
                ? 'VERIFIED_PAYMENT_RECORDED'
                : status === 'CREATE_UNKNOWN'
                  ? 'PAYMENT_UNKNOWN'
                  : status === 'PAYMENT_REVIEW'
                    ? 'RECONCILE_REQUIRED'
                    : 'FAILED';
      }
      return result;
    } catch (error) {
      outcome = 'failed';
      throw error;
    } finally {
      phaseFor(ctx)(`payment.${method}`, Date.now() - startedAt, outcome);
    }
  };
  const show = (ctx: Context, s: ui.Screen) =>
    render(ctx, s, navigation, options.reply, phaseFor(ctx));
  const presentPayment = (ctx: Context, task: () => Promise<number | undefined>) =>
    navigation.serialize(ctx, async () => {
      const previous = await navigation.active(ctx);
      const paymentMessageId = await task();
      if (previous && paymentMessageId && paymentMessageId !== previous.messageId)
        await navigation.retire(ctx, previous.messageId, phaseFor(ctx));
      else if (previous && paymentMessageId === previous.messageId)
        await navigation.clear(ctx, previous.messageId);
    });
  bot.use(async (ctx, next) => {
    const startedAt = Date.now();
    const trace = { correlationId: randomUUID(), outcome: 'completed' };
    const performanceTrace = createPerformanceTrace(trace.correlationId);
    traces.set(ctx, trace);
    console.info(
      JSON.stringify({
        service: 'bot',
        event: 'update.received',
        correlationId: trace.correlationId,
        updateKind: updateKind(ctx),
      }),
    );
    try {
      await runWithPerformanceTrace(performanceTrace, () =>
        botTraceContext.run(trace.correlationId, next),
      );
    } catch (error) {
      trace.outcome = 'middleware_error';
      throw error;
    } finally {
      console.info(
        JSON.stringify({
          service: 'bot',
          event: 'update.completed',
          ...performanceSummary(performanceTrace),
          correlationId: trace.correlationId,
          updateKind: updateKind(ctx),
          outcome: trace.outcome,
          durationMs: Date.now() - startedAt,
        }),
      );
    }
  });
  bot.use(async (ctx, next) => {
    if (options.testMode && !allowed.has(String(ctx.from?.id ?? ''))) return;
    if (!ctx.from || ctx.from.is_bot) return;
    if (ctx.chat?.type !== 'private') {
      if (!options.testMode) {
        await acknowledge(ctx, phaseFor(ctx));
        await show(ctx, {
          ...ui.privateOnly(),
        });
      }
      return;
    }
    await acknowledge(ctx, phaseFor(ctx));
    if (!rate.allow(String(ctx.from.id))) return;
    try {
      if (!repository) throw new Error('customer_repository_required');
      const claimed = await repository.claimUpdate(ctx.update.update_id, updateHash(ctx.update));
      if (!claimed) return;
      const owner = String(ctx.from.id);
      const profile = {
        username: ctx.from.username ?? null,
        first_name: ctx.from.first_name ?? null,
        last_name: ctx.from.last_name ?? null,
      };
      const hash = updateHash(profile);
      const previous = profiles.get(owner);
      const isLinkCommand = isCustomerTelegramLinkCommand(ctx);
      if (
        !isLinkCommand &&
        (!previous || previous.hash !== hash || Date.now() - previous.checkedAt > 300000)
      ) {
        await repository.ensureCustomer(owner, profile);
        if (profiles.size >= 1000) profiles.delete(profiles.keys().next().value!);
        profiles.set(owner, { hash, checkedAt: Date.now() });
      }
      if (ctx.message?.text?.startsWith('/'))
        await drafts?.clear(String(ctx.from.id), String(ctx.chat.id));
      const values = (await options.loadContent?.()) ?? {};
      await ui.contentContext.run(values, next);
    } catch {
      const trace = traces.get(ctx);
      if (trace) trace.outcome = 'handler_error';
      console.error(
        JSON.stringify({
          service: 'bot',
          code: 'UPDATE_FAILED',
          correlationId: traces.get(ctx)?.correlationId,
          updateKind: updateKind(ctx),
        }),
      );
      const values = (await options.loadContent?.().catch(() => ({}))) ?? {};
      const readCallback = ctx.callbackQuery?.data;
      const retry =
        readCallback &&
        isBotCallback(readCallback) &&
        /^(cats:|list:|detail:|orders(?::|$)|ordercheck:|ordercancel(?:confirm|keep)?:)/.test(
          readCallback,
        )
          ? readCallback
          : ctx.message?.text?.match(/^\/(products|danhmuc)(?:@\w+)?$/)
            ? 'cats:1'
            : undefined;
      await ui.contentContext.run(values, () => show(ctx, ui.errorScreen(retry))).catch(() => {});
    }
  });
  const catalog = async (ctx: Context, page = 1) => {
    if (!repository) {
      await show(ctx, ui.errorScreen());
      return;
    }
    const items = await repository.categories();
    if (items.length === 0) {
      const all = await repository.products(null, 1);
      await show(ctx, all.total ? ui.products(all) : ui.empty());
      return;
    }
    await show(ctx, ui.categories(items, page));
  };
  const myOrders = async (ctx: Context, page = 1) => {
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return show(ctx, ui.unavailable());
    if (!repository) {
      await show(ctx, ui.errorScreen());
      return;
    }
    const owner = String(ctx.from!.id);
    // The concrete repository can read an offset window with one sentinel row.
    // Keep the existing two-read fallback for lightweight test/adaptor repos.
    let orders;
    let hasNext: boolean;
    if (repository.ordersWindow) {
      const pageRows = await repository.ordersWindow(owner, (page - 1) * 5, 6);
      orders = pageRows.slice(0, 5);
      hasNext = pageRows.length > 5 && page < 10000;
    } else {
      orders = await repository.orders(owner, page, 5);
      hasNext =
        orders.length === 5 &&
        page < 10000 &&
        (await repository.orders(owner, page + 1, 5)).length > 0;
    }
    let links: Record<string, string> = {};
    if (options.orderLinks && orders.length) {
      try {
        links = await options.orderLinks(
          owner,
          orders.map((o) => o.publicCode),
        );
      } catch {
        console.error(JSON.stringify({ service: 'bot', code: 'ORDER_LINKS_UNAVAILABLE' }));
      }
    }
    try {
      await show(ctx, ui.orders(orders, links, false, { page, hasNext }));
    } catch (error) {
      // Telegram rejects some development URLs even though browsers accept them.
      // A confirmed 400 means no message was sent; retry as copyable text only.
      if (
        error instanceof GrammyError &&
        error.error_code === 400 &&
        /url|entities|entity/i.test(error.description)
      ) {
        console.error(
          JSON.stringify({
            service: 'bot',
            code: 'ORDER_LINK_REJECTED_BY_TELEGRAM',
            telegramStatus: 400,
          }),
        );
        await show(ctx, ui.orders(orders, links, true, { page, hasNext }));
        return;
      }
      console.error(
        JSON.stringify({
          service: 'bot',
          code: error instanceof GrammyError ? 'ORDER_TELEGRAM_FAILED' : 'ORDER_RENDER_FAILED',
          ...(error instanceof GrammyError ? { telegramStatus: error.error_code } : {}),
        }),
      );
      throw error;
    }
  };
  const confirm = async (
    ctx: Context,
    product: CustomerProduct,
    draft: ShoppingDraft,
    quantity: number,
    message?: string,
  ) => {
    const preview = createPreview(product, quantity);
    if (!preview) {
      await show(
        ctx,
        ui.quantity(
          product,
          draft,
          `Nhập số nguyên từ 1 đến ${product.quantityMax}, không vượt số hàng hiện có.`,
        ),
      );
      return;
    }
    const changed = await drafts?.change(
      String(ctx.from!.id),
      String(ctx.chat!.id),
      draft,
      'CONFIRM',
      product,
      quantity,
    );
    await show(
      ctx,
      changed
        ? ui.confirmation(preview, changed, Boolean(options.payments?.enabled), message)
        : ui.expiredDraft(),
    );
  };
  const begin = async (ctx: Context, product: CustomerProduct) => {
    if (!drafts) return show(ctx, ui.unavailable());
    if (!product.canPreview) return show(ctx, ui.detail(product));
    const draft = await drafts.start(String(ctx.from!.id), String(ctx.chat!.id), product);
    await show(ctx, ui.quantity(product, draft));
  };
  bot.command(['start', 'menu'], async (ctx) => {
    const payload = typeof ctx.match === 'string' ? ctx.match.trim() : '';
    if (payload.startsWith('link_') && options.confirmCustomerTelegramLink) {
      let text: string;
      try {
        const linked = await options.confirmCustomerTelegramLink(
          payload.slice('link_'.length),
          String(ctx.from?.id ?? ''),
        );
        text = linked
          ? 'Đã liên kết Telegram với tài khoản PhoStore của bạn.'
          : 'Liên kết Telegram không hợp lệ hoặc đã hết hạn. Hãy tạo mã mới trên website.';
      } catch (error) {
        const reason = error instanceof Error ? error.message : '';
        if (reason === 'LINK_CHALLENGE_INVALID' || reason === 'CUSTOMER_IDENTITY_SUBJECT_INVALID') {
          text = 'Liên kết Telegram không hợp lệ hoặc đã hết hạn. Hãy tạo mã mới trên website.';
        } else if (reason === 'ACCOUNT_MERGE_REVIEW_REQUIRED') {
          text =
            'Không thể tự động liên kết: hai hồ sơ đã có dữ liệu hoặc danh tính tài khoản riêng. Vui lòng liên hệ hỗ trợ để xem xét liên kết; tạo mã mới sẽ không giải quyết được xung đột này.';
        } else {
          text = 'Hệ thống tạm thời không thể xác nhận liên kết Telegram. Vui lòng thử lại sau.';
        }
        console.error(
          JSON.stringify({
            service: 'bot',
            event: 'customer_link.failed',
            code: [
              'LINK_CHALLENGE_INVALID',
              'CUSTOMER_IDENTITY_SUBJECT_INVALID',
              'ACCOUNT_MERGE_REVIEW_REQUIRED',
            ].includes(reason)
              ? reason
              : 'LINK_CONFIRM_UNAVAILABLE',
            correlationId: traces.get(ctx)?.correlationId,
          }),
        );
      }
      return show(ctx, { text, keyboard: new InlineKeyboard() });
    }
    await show(ctx, ui.home(content));
  });
  bot.command(['products', 'danhmuc'], (ctx) => catalog(ctx));
  bot.command(['orders', 'donhang'], (ctx) => myOrders(ctx));
  bot.command('help', (ctx) => show(ctx, ui.help()));
  bot.command('support', (ctx) => show(ctx, ui.support(content)));
  bot.command('terms', (ctx) => show(ctx, ui.terms(content)));
  bot.command('paysupport', (ctx) => show(ctx, ui.support(content, true)));
  bot.command('cancel', (ctx) => show(ctx, ui.home(content)));
  bot.on('message:text', async (ctx) => {
    const route = ui.replyKeyboardRoute(ctx.message.text);
    if (route) {
      await drafts?.clear(String(ctx.from.id), String(ctx.chat.id));
      if (route === 'catalog') return catalog(ctx);
      if (route === 'orders') return myOrders(ctx);
      if (route === 'support') return show(ctx, ui.support(content));
      if (route === 'help') return show(ctx, ui.help());
      if (route === 'terms') return show(ctx, ui.terms(content));
      return show(ctx, ui.home(content));
    }
    const draft = await drafts?.current(String(ctx.from.id), String(ctx.chat.id));
    // Ignore ordinary chat text outside a custom-quantity session; commands have
    // already been handled above and must not produce an expiry message.
    if (ctx.message.text.startsWith('/')) return;
    if (!draft) {
      if (await drafts?.consumeExpiredCustom(String(ctx.from.id), String(ctx.chat.id)))
        await show(ctx, ui.expiredDraft());
      return;
    }
    if (draft.stage !== 'CUSTOM') return;
    const product = await repository?.product(draft.productToken);
    if (!product?.canPreview) return show(ctx, ui.unavailable());
    const quantity = parseQuantity(ctx.message.text);
    if (quantity === null)
      return show(
        ctx,
        ui.quantity(product, draft, `Chỉ nhập số nguyên từ 1 đến ${product.quantityMax}.`),
      );
    await confirm(ctx, product, draft, quantity);
  });
  bot.on('callback_query:data', async (ctx) => {
    const rawData = ctx.callbackQuery.data;
    if (!isBotCallback(rawData)) return show(ctx, ui.unavailable());
    const data = rawData.startsWith('notice:') ? rawData.slice('notice:'.length) : rawData;
    const owner = String(ctx.from.id),
      chat = String(ctx.chat!.id);
    if (
      !data.startsWith('q:') &&
      !data.startsWith('pay') &&
      !data.startsWith('ordercheck:') &&
      !data.startsWith('ordercancel')
    )
      await drafts?.clear(owner, chat);
    if (data === 'home') return show(ctx, ui.home(content));
    if (data === 'orders' || data.startsWith('orders:'))
      return myOrders(ctx, Number(data.split(':')[1] ?? 1));
    if (['support', 'help', 'terms', 'paysupport'].includes(data))
      return show(
        ctx,
        data === 'help'
          ? ui.help()
          : data === 'terms'
            ? ui.terms(content)
            : ui.support(content, data === 'paysupport'),
      );
    const [action, id, page, operation] = data.split(':');
    if (
      action === 'ordercheck' ||
      action === 'refundrequest' ||
      action === 'ordercancel' ||
      action === 'ordercancelconfirm' ||
      action === 'ordercancelkeep'
    ) {
      if (!repository?.orderResolution) return show(ctx, ui.errorScreen());
      if (action === 'ordercancelkeep')
        return show(
          ctx,
          ui.orderResolution(
            await repository.orderResolution(owner, id!),
            Boolean(options.orderLinks),
          ),
        );
      if (action === 'ordercancel') {
        const detail = await repository.orderResolution(owner, id!);
        return show(
          ctx,
          detail.canCancel
            ? ui.orderCancellationConfirmation(detail)
            : ui.orderResolution(detail, Boolean(options.orderLinks)),
        );
      }
      if (action === 'ordercancelconfirm') {
        if (!options.payments?.enabled) return show(ctx, ui.errorScreen());
        const result = await paymentCall(ctx, 'orderCancel', () =>
          options.payments!.requestCustomerOrderCancellation(owner, id!),
        );
        const detail = await repository.orderResolution(owner, id!);
        return show(ctx, ui.orderCancellationResult(detail, result.outcome));
      }
      if (action === 'refundrequest') {
        if (!repository.requestRefund) return show(ctx, ui.errorScreen());
        await repository.requestRefund(owner, id!);
      }
      return show(
        ctx,
        ui.orderResolution(
          await repository.orderResolution(owner, id!),
          Boolean(options.orderLinks),
        ),
      );
    }
    if (action === 'orderopen') {
      if (!repository?.orderResolution || !options.orderLinks) return show(ctx, ui.unavailable());
      const links = await options.orderLinks(owner, [id!]);
      if (!links[id!]) return show(ctx, ui.unavailable());
      try {
        return await show(ctx, ui.openOrder(id!, links[id!]!));
      } catch (error) {
        if (
          error instanceof GrammyError &&
          error.error_code === 400 &&
          /url|entities|entity/i.test(error.description)
        )
          return show(ctx, ui.openOrder(id!, links[id!]!, true));
        throw error;
      }
    }
    if (
      action === 'paycheck' ||
      action === 'paycancel' ||
      action === 'paycancelconfirm' ||
      action === 'payqr'
    ) {
      if (!options.payments?.enabled) return show(ctx, ui.errorScreen());
      if (action === 'paycancel') {
        const current = await paymentCall(ctx, 'status', () =>
          options.payments!.status(id!, owner),
        );
        if (['PENDING', 'CREATE_UNKNOWN', 'CREATE_PENDING'].includes(current.status))
          return presentPayment(ctx, () => confirmCancellation(ctx, current, phaseFor(ctx)));
        return presentPayment(ctx, () =>
          showPayment(ctx, options.payments!, current, false, phaseFor(ctx)),
        );
      }
      const payment =
        action === 'payqr'
          ? await paymentCall(ctx, 'status', () => options.payments!.status(id!, owner))
          : action === 'paycheck'
            ? await paymentCall(ctx, 'check', () => options.payments!.check(id!, owner))
            : await paymentCall(ctx, 'cancel', () => options.payments!.cancel(id!, owner));
      return presentPayment(ctx, () =>
        showPayment(ctx, options.payments!, payment, action === 'payqr', phaseFor(ctx)),
      );
    }
    if (action === 'cats') return catalog(ctx, Number(id));
    if (!repository) return show(ctx, ui.errorScreen());
    if (action === 'list')
      return show(
        ctx,
        ui.products(await repository.products(id === 'all' ? null : id!, Number(page))),
      );
    if (action === 'q') {
      const draft = await drafts?.current(owner, chat, id!);
      if (!draft || draft.revision !== Number(page)) return show(ctx, ui.expiredDraft());
      const product = await repository.product(draft.productToken);
      if (!product?.canPreview) return show(ctx, ui.unavailable());
      if (operation === 'custom' || operation === 'change') {
        const changed = await drafts!.change(
          owner,
          chat,
          draft,
          operation === 'custom' ? 'CUSTOM' : 'QUANTITY',
          product,
        );
        return show(ctx, changed ? ui.quantity(product, changed) : ui.expiredDraft());
      }
      if (operation !== 'pay') return confirm(ctx, product, draft, Number(operation));
      if (draft.stage !== 'CONFIRM' || !draft.quantity) return show(ctx, ui.expiredDraft());
      const preview = createPreview(product, draft.quantity);
      if (!preview)
        return show(
          ctx,
          ui.quantity(product, draft, 'Số lượng đã vượt tồn kho. Vui lòng chọn lại.'),
        );
      if (
        product.priceVnd !== draft.unitPriceVnd ||
        product.availableStock !== draft.stock ||
        product.version !== draft.version
      )
        return confirm(
          ctx,
          product,
          draft,
          draft.quantity,
          'Giá hoặc tồn kho vừa thay đổi. Vui lòng kiểm tra và xác nhận lại.',
        );
      if (!options.payments?.enabled)
        return show(
          ctx,
          ui.confirmation(
            preview,
            draft,
            false,
            'Thanh toán chưa sẵn sàng. Vui lòng liên hệ hỗ trợ.',
          ),
        );
      const checkoutStartedAt = performance.now();
      try {
        console.info(
          JSON.stringify({
            service: 'bot',
            event: 'bot.checkout.started',
            correlationId: traces.get(ctx)?.correlationId,
            operation: 'create_payment_link',
            durationMs: 0,
          }),
        );
        const payment = await paymentCall(ctx, 'checkout', () =>
          options.payments!.checkout(
            product.id,
            owner,
            `${draft.token}_${draft.revision}`,
            draft.quantity!,
            { token: draft.token, revision: draft.revision, chat },
          ),
        );
        await presentPayment(ctx, () =>
          showPayment(ctx, options.payments!, payment, false, phaseFor(ctx)),
        );
        console.info(
          JSON.stringify({
            service: 'bot',
            event: 'bot.checkout.completed',
            correlationId: traces.get(ctx)?.correlationId,
            operation: 'create_payment_link',
            outcome:
              payment.checkoutOutcome ??
              (payment.status === 'PENDING'
                ? 'PAYOS_LINK_CREATED'
                : payment.status === 'CREATE_UNKNOWN'
                  ? 'PAYMENT_UNKNOWN'
                  : payment.status === 'PAYMENT_REVIEW'
                    ? 'RECONCILE_REQUIRED'
                    : 'FAILED'),
            paymentStatus: payment.status,
            durationMs: performance.now() - checkoutStartedAt,
          }),
        );
      } catch (error) {
        console.warn(
          JSON.stringify({
            service: 'bot',
            event: 'bot.checkout.failed',
            correlationId: traces.get(ctx)?.correlationId,
            operation: 'create_payment_link',
            outcome: 'failed',
            durationMs: performance.now() - checkoutStartedAt,
          }),
        );
        console.warn(
          JSON.stringify({
            service: 'bot',
            code: 'PAYMENT_CHECKOUT_FAILED',
            reason: error instanceof PaymentError ? error.code : 'UNKNOWN',
          }),
        );
        if (error instanceof PaymentError && error.code === 'QUOTE_CHANGED') {
          const latest = await repository.product(product.id);
          if (latest?.canPreview)
            return confirm(
              ctx,
              latest,
              draft,
              draft.quantity,
              'Giá hoặc tồn kho vừa thay đổi. Vui lòng xác nhận lại.',
            );
        }
        const message =
          error instanceof PaymentError &&
          ['SUPPLIER_OUT_OF_STOCK', 'SUPPLIER_INSUFFICIENT_QTY'].includes(error.code)
            ? 'Nguồn hàng vừa hết hoặc không đủ số lượng. Cửa hàng chưa tạo liên kết thanh toán; vui lòng kiểm tra lại sau.'
            : error instanceof PaymentError && error.code === 'SUPPLIER_PRICE_CHANGED'
              ? 'Giá vừa thay đổi nên chưa thể tạo thanh toán. Vui lòng xem lại sản phẩm.'
              : error instanceof PaymentError && error.code === 'SUPPLIER_STOCK_UNVERIFIED'
                ? 'Chưa thể xác minh tồn kho nguồn hàng. Cửa hàng chưa tạo liên kết thanh toán; vui lòng thử lại sau.'
                : error instanceof PaymentError && error.code === 'ACTIVE_ORDER_DIFFERENT_QUANTITY'
                  ? 'Bạn đã có đơn chờ thanh toán với số lượng khác. Kiểm tra hoặc hủy đơn đó trước khi tạo đơn mới.'
                  : error instanceof PaymentError &&
                      error.code === 'PAYMENT_RECONCILIATION_REQUIRED'
                    ? 'Phiên xác nhận này đang gắn với một thanh toán cần đối soát. Vui lòng mở “Sản phẩm” và chọn lại để bắt đầu đơn mới; cửa hàng không dùng lại QR cũ.'
                    : error instanceof PaymentError && error.code === 'SALES_MAINTENANCE'
                      ? 'Cửa hàng đang bảo trì thanh toán. Vui lòng quay lại sau.'
                      : 'Chưa thể tạo thanh toán. Kiểm tra Đơn hàng hoặc liên hệ hỗ trợ trước khi thử lại.';
        await show(ctx, ui.confirmation(preview, draft, false, message));
      }
      return;
    }
    const product = await repository.product(id!);
    if (!product) return show(ctx, ui.unavailable());
    if (action === 'detail') return show(ctx, ui.detail(product));
    return begin(ctx, product);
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
      controller = new AbortController();
      let release: (() => Promise<void>) | undefined;
      let maintenance: Promise<void> | undefined;
      try {
        await options.pollingHealth?.(false);
        release = await options.acquirePolling?.();
        await bot.init();
        const webhook = await bot.api.getWebhookInfo();
        if (webhook.url) throw new Error('TELEGRAM_WEBHOOK_CONFLICT');
        // Menu changes belong to the explicit audited Admin sync, never startup.
        let offset: number | undefined;
        let failures = 0;
        console.log(
          JSON.stringify({
            service: 'bot',
            status: options.testMode ? 'polling_test_mode' : 'polling',
          }),
        );
        const runPaymentMaintenance = async () => {
          if (!options.payments?.enabled) return;
          const startedAt = Date.now();
          const maintenanceCall = async <T>(method: string, call: () => Promise<T>): Promise<T> => {
            const phaseStartedAt = Date.now();
            let outcome = 'succeeded';
            try {
              return await call();
            } catch (error) {
              outcome = 'failed';
              throw error;
            } finally {
              console.info(
                JSON.stringify({
                  service: 'bot',
                  event: `payment.${method}`,
                  outcome,
                  durationMs: Date.now() - phaseStartedAt,
                }),
              );
            }
          };
          const expired = await maintenanceCall('expireDue', () => options.payments!.expireDue());
          const drained = await maintenanceCall('drain', () => options.payments!.drain());
          if (typeof options.payments!.recoverPending === 'function')
            await maintenanceCall('recoverPending', () => options.payments!.recoverPending());
          if (typeof options.payments!.recoverCancellations === 'function')
            await maintenanceCall('recoverCancellations', () =>
              options.payments!.recoverCancellations(),
            );
          await maintenanceCall('notifications', () =>
            options.payments!.notifications(async (user, view) => {
              if (!options.testMode || allowed.has(user))
                await telegramPresentation(paymentKeyboard(view), (markup) =>
                  bot.api.sendMessage(Number(user), paymentCaption(view), {
                    reply_markup: markup,
                    entities: paymentEntities(view),
                  }),
                );
            }),
          );
          console.info(
            JSON.stringify({
              service: 'bot',
              event: 'payment.maintenance',
              expired,
              drained,
              durationMs: Date.now() - startedAt,
            }),
          );
        };
        while (!controller.signal.aborted) {
          try {
            // One maintenance pass can run beside polling; slow notifications
            // must not delay receiving or acknowledging customer updates.
            if (!maintenance && options.payments?.enabled) {
              maintenance = runPaymentMaintenance()
                .catch(() => {
                  console.error(
                    JSON.stringify({ service: 'bot', code: 'PAYMENT_MAINTENANCE_FAILED' }),
                  );
                })
                .finally(() => {
                  maintenance = undefined;
                });
            }
            const updates = await bot.api.getUpdates(
              {
                timeout: 25,
                allowed_updates: ['message', 'callback_query'],
                ...(offset === undefined ? {} : { offset }),
              },
              controller.signal as Parameters<typeof bot.api.getUpdates>[1],
            );
            failures = 0;
            await options.pollingHealth?.(true);
            for (const update of updates) {
              if (controller.signal.aborted) break;
              await bot.handleUpdate(update);
              offset = update.update_id + 1;
              await options.pollingHealth?.(true);
            }
          } catch (error) {
            if (controller.signal.aborted) break;
            if (error instanceof GrammyError && [401, 403, 409].includes(error.error_code))
              throw new Error('TELEGRAM_POLLING_CONFLICT_OR_UNAUTHORIZED');
            await options.pollingHealth?.(false);
            if (++failures > 3) throw new Error('TELEGRAM_POLLING_UNAVAILABLE');
            const retrySeconds =
              error instanceof GrammyError && error.error_code === 429
                ? Math.min(300, Math.max(1, error.parameters.retry_after ?? failures))
                : failures;
            await delay(1000 * retrySeconds, undefined, { signal: controller.signal }).catch(
              () => {},
            );
          }
        }
      } finally {
        // Retain the singleton consumer lock until all maintenance writes and
        // notification sends finish; a replacement consumer must not overlap.
        await maintenance;
        await options.pollingHealth?.(false).catch(() => {});
        try {
          await release?.();
        } finally {
          running = false;
        }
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
