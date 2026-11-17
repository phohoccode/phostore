import { GrammyError, type Context } from 'grammy';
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
