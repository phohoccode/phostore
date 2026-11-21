import { type Context } from 'grammy';
import type { BotHandlerDependencies } from './bot-types.js';
import * as ui from './presenters.js';

export function createCatalogHandlers(deps: BotHandlerDependencies) {
  const { repository, show } = deps;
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
  return { catalog };
}
