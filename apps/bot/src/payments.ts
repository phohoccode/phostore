import QRCode from 'qrcode';
import type { MessageEntity } from 'grammy/types';
import { GrammyError, InputFile, InlineKeyboard, type Context } from 'grammy';
import type { PaymentEngine, PaymentView } from '@sumistore/payments';
import { callbackButton, copyButton, vnd } from './presenters.js';
import { formatBotTime } from '@sumistore/contracts';
import { telegramPresentation } from './reliability.js';
import { messageIdOf } from './navigation.js';

export type PaymentPhaseLogger = (event: string, durationMs: number, outcome: string) => void;

async function measurePhase<T>(
  phase: PaymentPhaseLogger | undefined,
  event: string,
  call: () => Promise<T>,
): Promise<T> {
  const startedAt = Date.now();
  let outcome = 'succeeded';
  try {
    return await call();
  } catch (error) {
    outcome = 'failed';
    throw error;
  } finally {
    phase?.(event, Date.now() - startedAt, outcome);
  }
}

const labels = {
  CREATE_PENDING: 'Đang chuẩn bị',
  CREATE_UNKNOWN: 'Chưa rõ kết quả tạo QR; cần kiểm tra',
  PENDING: 'Chờ thanh toán',
  CANCEL_PENDING: 'Đang kiểm tra hủy đơn',
  PAID: 'Đã thanh toán, đang chờ xử lý',
  EXPIRED: 'Hết hạn',
  CANCELED: 'Đã hủy',
  PAYMENT_REVIEW: 'Cần hỗ trợ kiểm tra thanh toán',
  FAILED: 'Không tạo được thanh toán',
};
const clean = (s: string) =>
  s
    .replace(/[\r\n]/g, ' ')
    .slice(0, 180)
    .replace(/[\uD800-\uDBFF]$/, '');
export function paymentCaption(p: PaymentView) {
  const summary = `${clean(p.title)}\nĐơn giá: ${vnd(p.unitPriceVnd)}\nSố lượng: ${p.quantity}\nTổng tiền: ${vnd(p.amountVnd)}`;
  const reconciliationRequired =
    p.checkoutOutcome === 'RECONCILE_REQUIRED' || p.checkoutOutcome === 'PAYMENT_UNKNOWN';
  const hint = reconciliationRequired
    ? 'Chưa xác nhận được kết quả thanh toán. Kiểm tra cùng đơn này hoặc dùng /paysupport; không tạo thêm thanh toán nếu đã chuyển khoản.'
    : p.status === 'PENDING'
      ? 'Quét QR trong chat để thanh toán đúng số tiền và thời hạn. Nếu đã chuyển khoản, kiểm tra trạng thái và không thanh toán lại.'
      : p.status === 'PAID'
        ? 'Đã ghi nhận thanh toán. Theo dõi giao hàng tại Đơn hàng; bạn không cần thanh toán lại.'
        : ['EXPIRED', 'CANCELED', 'FAILED'].includes(p.status)
          ? 'Không chuyển khoản theo QR này. Nếu bạn đã chuyển khoản, liên hệ /paysupport kèm mã đơn.'
          : 'Chưa xác nhận được kết quả thanh toán. Kiểm tra cùng đơn này hoặc dùng /paysupport; không tạo thêm thanh toán nếu đã chuyển khoản.';
  if (p.mode === 'LIVE')
    return `💳 Thanh toán đơn hàng\n\n${summary}\nMã đơn: ${p.publicCode}${p.transferDescription && !reconciliationRequired ? `\nNội dung chuyển khoản: ${p.transferDescription}` : ''}\nHạn thanh toán: ${formatBotTime(p.expiresAt)} (giờ Việt Nam)\nTrạng thái: ${reconciliationRequired ? 'Đang đối soát thanh toán' : labels[p.status]}\n\n${hint}`;
  return `🧪 TEST — KHÔNG CHUYỂN KHOẢN\n\nMã đơn: ${p.publicCode}\n${summary}\nHạn thanh toán: ${formatBotTime(p.expiresAt)} (giờ Việt Nam)\nTrạng thái: ${labels[p.status]}\n\nQR tổng hợp để kiểm thử, không phải VietQR ngân hàng. Không dùng để chuyển tiền. Chưa mở mua/giao hàng thật.`;
}
export function paymentEntities(p: PaymentView): MessageEntity[] {
  const text = paymentCaption(p);
  return ['Mã đơn: ', 'Nội dung chuyển khoản: ', 'Tổng tiền: '].flatMap((label) => {
    const start = text.indexOf(`\n${label}`);
    if (start < 0) return [];
    const offset = start + 1 + label.length;
    const end = text.indexOf('\n', offset);
    return [
      {
        type: label === 'Tổng tiền: ' ? ('bold' as const) : ('code' as const),
        offset,
        length:
          label === 'Nội dung chuyển khoản: '
            ? p.transferDescription!.length
            : (end < 0 ? text.length : end) - offset,
      },
    ];
  });
}
export function paymentKeyboard(p: PaymentView) {
  const k = new InlineKeyboard();
  const reconciliationRequired =
    p.checkoutOutcome === 'RECONCILE_REQUIRED' || p.checkoutOutcome === 'PAYMENT_UNKNOWN';
  copyButton(k, 'copy', '📋 Sao chép mã đơn', p.publicCode).row();
  if (
    p.mode === 'LIVE' &&
    p.status === 'PENDING' &&
    !reconciliationRequired &&
    p.transferDescription &&
    p.transferDescription.length <= 256
  )
    copyButton(k, 'copy', '📋 Sao chép nội dung chuyển khoản', p.transferDescription).row();
  if (p.status === 'PENDING' && !reconciliationRequired)
    callbackButton(k, 'qr', '📷 Gửi lại QR', `payqr:${p.token}`).row();
  if (['PENDING', 'CREATE_UNKNOWN', 'CREATE_PENDING'].includes(p.status)) {
    callbackButton(k, 'refresh', '🔄 Kiểm tra thanh toán', `paycheck:${p.token}`).row();
    if (!reconciliationRequired)
      callbackButton(k, 'cancel', '✖️ Hủy đơn chưa thanh toán', `paycancel:${p.token}`).row();
  }
  callbackButton(k, 'order', '📦 Đơn hàng', 'orders');
  callbackButton(k, 'home', '🏠 Menu chính', 'home');
  k.row();
  callbackButton(k, 'support', '💬 Hỗ trợ thanh toán', 'paysupport');
  return k;
}
export async function qrPng(payload: string, mode: 'TEST' | 'LIVE' = 'TEST') {
  if (
    !payload ||
    Buffer.byteLength(payload, 'utf8') > 2048 ||
    (mode === 'TEST'
      ? !payload.startsWith('TEST_ONLY|')
      : /TEST_ONLY|MOCK_NOT_A_PAYMENT/i.test(payload))
  )
    throw new Error('NON_PAYMENT_QR_REJECTED');
  return QRCode.toBuffer(payload, {
    type: 'png',
    width: 384,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}
export function cancelPaymentScreen(p: PaymentView) {
  const keyboard = new InlineKeyboard();
  callbackButton(keyboard, 'cancel', '✖️ Xác nhận hủy đơn', `paycancelconfirm:${p.token}`).row();
  callbackButton(keyboard, 'back', '⬅️ Giữ đơn · Kiểm tra', `paycheck:${p.token}`);
  return {
    text: `${paymentCaption(p)}\n\nBạn muốn hủy đơn chưa thanh toán này? Nếu đã chuyển khoản, hãy giữ đơn và liên hệ /paysupport.`,
    keyboard,
  };
}

async function paymentMessage(
  ctx: Context,
  text: string,
  entities: MessageEntity[],
  keyboard: InlineKeyboard,
  phase?: PaymentPhaseLogger,
): Promise<number | undefined> {
  const send = <T>(call: () => Promise<T>) => measurePhase(phase, 'telegram.payment_send', call);
  const message = ctx.callbackQuery?.message;
  if (message) {
    try {
      if ('photo' in message && message.photo && text.length <= 1024) {
        await send(() =>
          telegramPresentation(keyboard, (markup) =>
            ctx.editMessageCaption({
              caption: text,
              caption_entities: entities,
              reply_markup: markup,
            }),
          ),
        );
        return messageIdOf(message);
      }
      if ('text' in message) {
        await send(() =>
          telegramPresentation(keyboard, (markup) =>
            ctx.editMessageText(text, {
              entities,
              reply_markup: markup,
              link_preview_options: { is_disabled: true },
            }),
          ),
        );
        return messageIdOf(message);
      }
    } catch (error) {
      if (
        error instanceof GrammyError &&
        error.error_code === 400 &&
        /message is not modified/i.test(error.description)
      )
        return;
      if (!(
        error instanceof GrammyError &&
        error.error_code === 400 &&
        /message.*(edit|not found)|no caption/i.test(error.description)
      ))
        throw error;
    }
  }
  const result = await send(() =>
    telegramPresentation(keyboard, (markup) =>
      ctx.reply(text, {
        entities,
        reply_markup: markup,
        link_preview_options: { is_disabled: true },
      }),
    ),
  );
  return messageIdOf(result);
}

export async function confirmCancellation(
  ctx: Context,
  p: PaymentView,
  phase?: PaymentPhaseLogger,
) {
  const screen = cancelPaymentScreen(p);
  return paymentMessage(ctx, screen.text, paymentEntities(p), screen.keyboard, phase);
}

export async function showPayment(
  ctx: Context,
  engine: PaymentEngine,
  p: PaymentView,
  resendQr = false,
  phase?: PaymentPhaseLogger,
): Promise<number | undefined> {
  const text = paymentCaption(p);
  const entities = paymentEntities(p);
  const keyboard = paymentKeyboard(p);
  // Status/cancel callbacks update the existing payment message. Only checkout
  // and explicit payqr request QR bytes; neither ever replays checkout here.
  if (!resendQr && ctx.callbackQuery?.data?.startsWith('pay')) {
    return paymentMessage(ctx, text, entities, keyboard, phase);
  }
  const qr =
    p.status === 'PENDING'
      ? await measurePhase(phase, 'payment.qr', () => engine.qr(p.token, String(ctx.from!.id)))
      : null;
  if (!qr) return paymentMessage(ctx, text, entities, keyboard, phase);
  try {
    const png = await measurePhase(phase, 'payment.qr_render', () => qrPng(qr, p.mode));
    const result = await measurePhase(phase, 'telegram.payment_send', () =>
      telegramPresentation(keyboard, (markup) =>
        ctx.replyWithPhoto(new InputFile(png, 'payos-checkout.png'), {
          caption: text,
          caption_entities: entities,
          reply_markup: markup,
        }),
      ),
    );
    return messageIdOf(result);
  } catch {
    // Telegram may have accepted a timed-out photo. Do not claim NOT_SENT or
    // blindly resend; the explicit resend action always reuses this intent.
    const result = await measurePhase(phase, 'telegram.payment_send', () =>
      telegramPresentation(keyboard, (markup) =>
        ctx.reply(
          `${text}\n\nChưa xác nhận được việc gửi ảnh QR. Kiểm tra tin nhắn trước đó; nếu chưa thấy, bấm Gửi lại QR để dùng cùng đơn này.`,
          { entities, reply_markup: markup },
        ),
      ),
    );
    return messageIdOf(result);
  }
}
