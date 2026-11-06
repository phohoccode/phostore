import QRCode from 'qrcode';
import { InputFile, InlineKeyboard, type Context } from 'grammy';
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
  const summary = `${clean(p.title)}\nĐơn giá: ${vnd(p.unitPriceVnd)}\nSố lượng: ${p.quantity}\nTổng tiền: ${vnd(p.amountVnd)}`;
  if (p.mode === 'LIVE')
    return `${summary}\nMã đơn: ${p.publicCode}${p.transferDescription ? `\nNội dung chuyển khoản: ${clean(p.transferDescription)}` : ''}\nHạn: ${new Date(p.expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}\nTrạng thái: ${labels[p.status]}`;
  return `🧪 TEST — KHÔNG CHUYỂN KHOẢN\n\nMã đơn: ${p.publicCode}\n${summary}\nHạn: ${new Date(p.expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}\nTrạng thái: ${labels[p.status]}\n\nQR chỉ chứa dữ liệu tổng hợp để kiểm thử, không phải VietQR ngân hàng. Không quét để chuyển tiền. Chưa mở mua/giao hàng thật.`;
}
export function paymentKeyboard(p: PaymentView) {
  const k = new InlineKeyboard();
  if (p.status === 'PENDING') k.text('📷 Gửi lại QR', `payqr:${p.token}`).row();
  if (['PENDING', 'CREATE_UNKNOWN', 'CREATE_PENDING'].includes(p.status))
    k.text('🔄 Kiểm tra thanh toán', `paycheck:${p.token}`)
      .row()
      .text('✖️ Hủy', `paycancel:${p.token}`)
      .row();
  return k.text('📦 Quay lại đơn hàng', 'orders').text('🏠 Menu chính', 'home');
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
        `${paymentCaption(p)}\n\nChưa gửi được ảnh QR. Nhấn Gửi lại QR để thử lại với cùng đơn thanh toán.`,
        { reply_markup: options.reply_markup },
      );
    }
  } else await ctx.reply(paymentCaption(p), { reply_markup: options.reply_markup });
}
