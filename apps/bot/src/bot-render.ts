import type { Context } from 'grammy';
import type { BotRuntimeOptions } from './bot-types.js';
import { messageIdOf, NavigationLifecycle } from './navigation.js';
import * as ui from './presenters.js';
import { telegramCall, telegramPresentation } from './reliability.js';

export async function render(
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
      // Worker notifications/delivery can appear below the anchor without this
      // process knowing. Always send navigation at the bottom, even for paging.
      // Never edit a callback source that may now be a payment/order message.
      const replyKeyboard =
        screen.replyKeyboard && !(await navigation.keyboardInstalled(ctx))
          ? screen.replyKeyboard
          : undefined;
      const options = {
        ...(screen.entities ? { entities: screen.entities } : {}),
        ...(ctx.msg?.message_thread_id ? { message_thread_id: ctx.msg.message_thread_id } : {}),
        link_preview_options: { is_disabled: true },
      };
      const result = reply
        ? await reply(ctx, screen.text, {
            ...options,
            reply_markup: replyKeyboard ?? screen.keyboard,
          })
        : replyKeyboard
          ? await telegramCall(() =>
              ctx.reply(screen.text, { ...options, reply_markup: replyKeyboard }),
            )
          : await telegramPresentation(screen.keyboard, (markup) =>
              ctx.reply(screen.text, { ...options, reply_markup: markup }),
            );
      phase?.('telegram.send', Date.now() - startedAt, 'succeeded');
      const messageId = messageIdOf(result);
      if (!messageId) return;
      if (screen.persistent) {
        const previous = await navigation.active(ctx);
        if (previous) await navigation.retire(ctx, previous.messageId, phase);
      } else {
        await navigation.replace(
          ctx,
          messageId,
          replyKeyboard ? 'REPLY_HOME' : 'TEXT',
          phase,
          screen.navigationKind ?? 'NOTICE',
          Boolean(replyKeyboard),
        );
      }
    } catch (error) {
      outcome = 'failed';
      throw error;
    } finally {
      phase?.('navigation.render', Date.now() - startedAt, outcome);
    }
  });
}

export async function acknowledge(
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
