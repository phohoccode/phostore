import { GrammyError, type Context } from 'grammy';
import type { BotHandlerDependencies } from './bot-types.js';
import * as ui from './presenters.js';

export function createDeliveryHandlers(deps: BotHandlerDependencies) {
  const { options, repository, show } = deps;
  const openDelivery = async (ctx: Context, id: string, owner: string) => {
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
  };
  return { openDelivery };
}
