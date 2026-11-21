import { type Context } from 'grammy';
import type { BotHandlerDependencies } from './bot-types.js';
import * as ui from './presenters.js';

export function createRefundSupportHandlers(deps: BotHandlerDependencies) {
  const { options, repository, content, show, paymentCall } = deps;
  const orderResolution = async (ctx: Context, action: string, id: string, owner: string) => {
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
      ui.orderResolution(await repository.orderResolution(owner, id!), Boolean(options.orderLinks)),
    );
  };
  const support = (ctx: Context, data: string) =>
    show(
      ctx,
      data === 'help'
        ? ui.help()
        : data === 'terms'
          ? ui.terms(content)
          : ui.support(content, data === 'paysupport'),
    );
  return { orderResolution, support };
}
