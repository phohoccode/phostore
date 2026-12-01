import {
  createPerformanceTrace,
  performanceSummary,
  runWithPerformanceTrace,
} from '@sumistore/config';
import { BOT_SUPPORT_TEXT, botCommands, type BotContentValues } from '@sumistore/contracts';
import { updateHash } from '@sumistore/customer';
import { Bot, type Context } from 'grammy';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { isBotCallback, isCustomerTelegramLinkCommand } from './bot-callback-verification.js';
import { createPollingRuntime } from './bot-polling.js';
import { acknowledge, render } from './bot-render.js';
import { registerBotRoutes } from './bot-routes.js';
import type { BotRuntime, BotRuntimeOptions, BotTrace } from './bot-types.js';
import { NavigationLifecycle } from './navigation.js';
import * as ui from './presenters.js';
import { telegramCall, UserRateLimit } from './reliability.js';
export { isBotCallback } from './bot-callback-verification.js';
export type { BotRuntime, BotRuntimeOptions } from './bot-types.js';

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
      const sourceId = ctx.callbackQuery?.message?.message_id;
      // Payment presentation may convert its callback source into a durable text
      // message. Persist protection BEFORE that edit, including ambiguous timeouts.
      if (previous && sourceId === previous.messageId)
        await navigation.clear(ctx, previous.messageId, true);
      const paymentMessageId = await task();
      if (previous && paymentMessageId && paymentMessageId !== previous.messageId) {
        if (sourceId === previous.messageId)
          await navigation.cleanupDetached(ctx, previous.messageId, phaseFor(ctx));
        else await navigation.retire(ctx, previous.messageId, phaseFor(ctx));
      }
    });
  bot.catch((botError) => {
    const trace = traces.get(botError.ctx);
    if (trace) trace.outcome = 'handler_error';
    console.error(
      JSON.stringify({
        service: 'bot',
        code: 'UPDATE_FAILED',
        correlationId: trace?.correlationId,
        updateKind: updateKind(botError.ctx),
      }),
    );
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
  bot.catch((botError) => {
    const trace = traces.get(botError.ctx);
    if (trace) trace.outcome = 'handler_error';
    console.error(
      JSON.stringify({
        service: 'bot',
        code: 'UPDATE_FAILED',
        correlationId: trace?.correlationId,
        updateKind: updateKind(botError.ctx),
      }),
    );
  });
  bot.use(async (ctx, next) => {
    if (options.testMode && !allowed.has(String(ctx.from?.id ?? ''))) return;
    if (!ctx.from || ctx.from.is_bot) return;
    if (ctx.chat?.type !== 'private') {
      if (!options.testMode) {
        try {
          await acknowledge(ctx, phaseFor(ctx));
          await show(ctx, {
            ...ui.privateOnly(),
          });
        } catch {
          const trace = traces.get(ctx);
          if (trace) trace.outcome = 'private_only_failed';
          console.warn(
            JSON.stringify({
              service: 'bot',
              code: 'PRIVATE_NOTICE_FAILED',
              correlationId: trace?.correlationId,
              updateKind: updateKind(ctx),
            }),
          );
        }
      }
      return;
    }
    await acknowledge(ctx, phaseFor(ctx));
    if (!rate.allow(String(ctx.from.id))) return;
    return navigation.serialize(ctx, async () => {
      try {
        if (!repository) throw new Error('customer_repository_required');
        const claimed = await repository.claimUpdate(ctx.update.update_id, updateHash(ctx.update));
        if (!claimed) return;
        if (
          repository.claimNavigationUpdate &&
          !(await repository.claimNavigationUpdate(
            String(ctx.from!.id),
            String(ctx.chat!.id),
            ctx.msg?.message_thread_id ?? 0,
            ctx.update.update_id,
          ))
        )
          return;
        const callback = ctx.callbackQuery?.data;
        if (callback && (await navigation.isStaleCatalogueCallback(ctx, callback))) {
          phaseFor(ctx)('stale_callback', 0, 'ignored');
          return;
        }
        const owner = String(ctx.from!.id);
        const profile = {
          username: ctx.from!.username ?? null,
          first_name: ctx.from!.first_name ?? null,
          last_name: ctx.from!.last_name ?? null,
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
          await drafts?.clear(String(ctx.from!.id), String(ctx.chat!.id));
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
  });
  registerBotRoutes(bot, {
    options,
    repository,
    drafts,
    content,
    traces,
    show,
    phaseFor,
    paymentCall,
    presentPayment,
  });
  return createPollingRuntime(bot, options, allowed);
}
export async function runBot(options: BotRuntimeOptions): Promise<void> {
  if (!options.pollingEnabled && !options.pollingEnabledCheck) {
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
