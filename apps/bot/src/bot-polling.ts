import { Bot, GrammyError } from 'grammy';
import { setTimeout as delay } from 'node:timers/promises';
import type { BotRuntime, BotRuntimeOptions } from './bot-types.js';
import { paymentCaption, paymentEntities, paymentKeyboard } from './payments.js';
import { telegramPresentation } from './reliability.js';

export function createPollingRuntime(
  bot: Bot,
  options: BotRuntimeOptions,
  allowed: Set<string>,
): BotRuntime {
  let controller: AbortController | undefined;
  let running = false;
  return {
    bot,
    startPolling: async () => {
      if (!options.pollingEnabled && !options.pollingEnabledCheck)
        throw new Error('BOT_POLLING_ENABLED=false');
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
          let expired = 0;
          let drained = 0;
          const acquired = await (
            options.paymentMaintenanceLock ??
            (async (work) => {
              await work({ assertHeld: () => {} });
              return true;
            })
          )(async ({ assertHeld }) => {
            assertHeld();
            expired = await maintenanceCall('expireDue', () => options.payments!.expireDue());
            assertHeld();
            drained = await maintenanceCall('drain', () => options.payments!.drain());
            assertHeld();
            if (typeof options.payments!.recoverPending === 'function')
              await maintenanceCall('recoverPending', () => options.payments!.recoverPending());
            assertHeld();
            if (typeof options.payments!.recoverCancellations === 'function')
              await maintenanceCall('recoverCancellations', () =>
                options.payments!.recoverCancellations(),
              );
          });
          if (!acquired)
            console.info(JSON.stringify({ service: 'bot', code: 'PAYMENT_MAINTENANCE_DEFERRED' }));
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
          let pollingEnabled = options.pollingEnabled;
          if (options.pollingEnabledCheck) {
            try {
              pollingEnabled = await options.pollingEnabledCheck();
            } catch {
              // A settings read failure fails closed while the process stays alive.
              pollingEnabled = false;
            }
          }
          if (!pollingEnabled) {
            await options.pollingHealth?.(false);
            await delay(2000, undefined, { signal: controller.signal }).catch(() => {});
            continue;
          }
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
