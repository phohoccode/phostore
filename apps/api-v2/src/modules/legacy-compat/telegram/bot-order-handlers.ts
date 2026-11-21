import { GrammyError, type Context } from 'grammy';
import type { BotHandlerDependencies } from './bot-types.js';
import * as ui from './presenters.js';

export function createOrderHandlers(deps: BotHandlerDependencies) {
  const { options, repository, show } = deps;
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
  return { myOrders };
}
