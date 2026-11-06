import QRCode from 'qrcode';
import { InputFile, InlineKeyboard, type Context } from 'grammy';
import { randomBytes } from 'node:crypto';
import type { PaymentEngine, PaymentView } from '@sumistore/payments';
import { vnd } from './presenters.js';

const labels = {
  CREATE_PENDING: 'Đang chuẩn bị',
  CREATE_UNKNOWN: 'Chưa rõ kết quả tạo QR; cần kiểm tra',
  PENDING: 'Chờ thanh toán',
  PAID: 'Đã thanh toán, đang chờ xử lý',
  EXPIRED: 'Hết hạn',
  CANCELED: 'Đã hủy',
  PAYMENT_REVIEW: 'Cần hỗ trợ kiểm tra thanh toán',
  FAILED: 'Không tạo được thanh toán',
};
const clean = (s: string) => s.replace(/[\r\n]/g, ' ').slice(0, 180);
export function paymentCaption(p: PaymentView) {
  if (p.mode === 'LIVE')
    return `${clean(p.title)}\nSố tiền: ${vnd(p.amountVnd)}\nMã đơn: ${p.publicCode}\nHạn: ${new Date(p.expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}\nTrạng thái: ${labels[p.status]}`;
  return `🧪 TEST — KHÔNG CHUYỂN KHOẢN\n\nMã đơn: ${p.publicCode}\n${clean(p.title)}\nSố lượng: ${p.quantity}\nSố tiền thử: ${vnd(p.amountVnd)}\nHạn: ${new Date(p.expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}\nTrạng thái: ${labels[p.status]}\n\nQR chỉ chứa dữ liệu tổng hợp để kiểm thử, không phải VietQR ngân hàng. Không quét để chuyển tiền. Chưa mở mua/giao hàng thật.`;
}
export function paymentKeyboard(p: PaymentView) {
  const k = new InlineKeyboard();
  if (['PENDING', 'CREATE_UNKNOWN', 'CREATE_PENDING'].includes(p.status))
    k.text('🔄 Kiểm tra thanh toán', `paycheck:${p.token}`)
      .row()
      .text('✖️ Hủy', `paycancel:${p.token}`)
      .row();
  return k.text('📦 Đơn hàng', 'orders').text('🏠 Menu chính', 'home');
}
export function checkoutButton(productToken: string, mode: 'TEST' | 'LIVE' = 'TEST') {
  return new InlineKeyboard()
    .text(
      mode === 'LIVE' ? 'Thanh toán bằng QR payOS' : '🧪 Mua ngay · TEST QR',
      `buy:${productToken}:${randomBytes(8).toString('base64url')}`,
    )
    .row()
    .text('⬅️ Quay lại', `detail:${productToken}`)
    .text('🏠 Menu chính', 'home');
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
export async function showPayment(ctx: Context, engine: PaymentEngine, p: PaymentView) {
  const qr = p.status === 'PENDING' ? await engine.qr(p.token, String(ctx.from!.id)) : null;
  const options = { caption: paymentCaption(p), reply_markup: paymentKeyboard(p) };
  if (qr) {
    try {
      await ctx.replyWithPhoto(
        new InputFile(await qrPng(qr, p.mode), 'payos-checkout.png'),
        options,
      );
    } catch {
      // Reuse this intent on retry; a photo transport error must never recreate checkout.
      await ctx.reply(
        `${paymentCaption(p)}\n\nChưa gửi được ảnh QR. Nhấn kiểm tra thanh toán để thử lại.`,
        { reply_markup: options.reply_markup },
      );
    }
  } else await ctx.reply(paymentCaption(p), { reply_markup: options.reply_markup });
}
