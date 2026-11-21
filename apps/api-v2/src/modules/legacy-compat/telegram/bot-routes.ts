import { Bot, InlineKeyboard } from 'grammy';
import { isBotCallback } from './bot-callback-verification.js';
import { createCatalogHandlers } from './bot-catalog-handlers.js';
import { createCheckoutHandlers } from './bot-checkout-handlers.js';
import { createDeliveryHandlers } from './bot-delivery-handlers.js';
import { createOrderHandlers } from './bot-order-handlers.js';
import { createRefundSupportHandlers } from './bot-refund-support-handlers.js';
import type { BotHandlerDependencies } from './bot-types.js';
import * as ui from './presenters.js';
export function registerBotRoutes(bot: Bot, deps: BotHandlerDependencies) {
  const { options, repository, drafts, content, traces, show } = deps;
  const { catalog } = createCatalogHandlers(deps);
  const { myOrders } = createOrderHandlers(deps);
  const { openDelivery } = createDeliveryHandlers(deps);
  const { orderResolution, support } = createRefundSupportHandlers(deps);
  const { begin, paymentAction, quantityAction, customQuantity } = createCheckoutHandlers(deps);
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
      return show(ctx, { text, keyboard: new InlineKeyboard(), persistent: true });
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
    return customQuantity(ctx);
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
    if (['support', 'help', 'terms', 'paysupport'].includes(data)) return support(ctx, data);
    const [action, id, page, operation] = data.split(':');
    if (
      action === 'ordercheck' ||
      action === 'refundrequest' ||
      action === 'ordercancel' ||
      action === 'ordercancelconfirm' ||
      action === 'ordercancelkeep'
    )
      return orderResolution(ctx, action, id!, owner);
    if (action === 'orderopen') return openDelivery(ctx, id!, owner);
    if (
      action === 'paycheck' ||
      action === 'paycancel' ||
      action === 'paycancelconfirm' ||
      action === 'payqr'
    )
      return paymentAction(ctx, action, id!, owner);
    if (action === 'cats') return catalog(ctx, Number(id));
    if (!repository) return show(ctx, ui.errorScreen());
    if (action === 'list')
      return show(
        ctx,
        ui.products(await repository.products(id === 'all' ? null : id!, Number(page))),
      );
    if (action === 'q') return quantityAction(ctx, id!, page, operation, owner, chat);
    const product = await repository.product(id!);
    if (!product) return show(ctx, ui.unavailable());
    if (action === 'detail') return show(ctx, ui.detail(product));
    return begin(ctx, product);
  });
  bot.on('callback_query', (ctx) => show(ctx, ui.unavailable()));
}
