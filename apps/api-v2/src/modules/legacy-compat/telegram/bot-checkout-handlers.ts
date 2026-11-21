import {
  createPreview,
  parseQuantity,
  type CustomerProduct,
  type ShoppingDraft,
} from '@sumistore/customer';
import { PaymentError } from '@sumistore/payments';
import { type Context } from 'grammy';
import { performance } from 'node:perf_hooks';
import type { BotHandlerDependencies } from './bot-types.js';
import { confirmCancellation, showPayment } from './payments.js';
import * as ui from './presenters.js';

export function createCheckoutHandlers(deps: BotHandlerDependencies) {
  const { options, repository, drafts, traces, show, phaseFor, paymentCall, presentPayment } = deps;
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
  const paymentAction = async (ctx: Context, action: string, id: string, owner: string) => {
    if (!options.payments?.enabled) return show(ctx, ui.errorScreen());
    if (action === 'paycancel') {
      const current = await paymentCall(ctx, 'status', () => options.payments!.status(id!, owner));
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
  };
  const quantityAction = async (
    ctx: Context,
    id: string,
    page: string | undefined,
    operation: string | undefined,
    owner: string,
    chat: string,
  ) => {
    if (!repository) return show(ctx, ui.errorScreen());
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
      return show(ctx, ui.quantity(product, draft, 'Số lượng đã vượt tồn kho. Vui lòng chọn lại.'));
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
                : error instanceof PaymentError && error.code === 'PAYMENT_RECONCILIATION_REQUIRED'
                  ? 'Phiên xác nhận này đang gắn với một thanh toán cần đối soát. Vui lòng mở “Sản phẩm” và chọn lại để bắt đầu đơn mới; cửa hàng không dùng lại QR cũ.'
                  : error instanceof PaymentError && error.code === 'SALES_MAINTENANCE'
                    ? 'Cửa hàng đang bảo trì thanh toán. Vui lòng quay lại sau.'
                    : 'Chưa thể tạo thanh toán. Kiểm tra Đơn hàng hoặc liên hệ hỗ trợ trước khi thử lại.';
      await show(ctx, ui.confirmation(preview, draft, false, message));
    }
    return;
  };
  const customQuantity = async (ctx: import('grammy').Filter<Context, 'message:text'>) => {
    const draft = await drafts?.current(String(ctx.from.id), String(ctx.chat.id));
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
  };
  return { confirm, begin, paymentAction, quantityAction, customQuantity };
}
