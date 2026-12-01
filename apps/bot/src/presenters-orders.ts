import { customerFrontendOrigin, customerOrderStatusLabels } from '@sumistore/customer';
import { formatBotTime } from '@sumistore/contracts';
import { InlineKeyboard } from 'grammy';
import type { MessageEntity } from 'grammy/types';
import type { CustomerOrder } from '@sumistore/customer';
import {
  callbackButton,
  clip,
  copy,
  copyButton,
  navigation,
  urlButton,
  vnd,
  type Screen,
} from './presenters-shared.js';

const ORDER_STAGE_LABELS: Record<string, string> = {
  PAID: 'Đã thanh toán',
  PENDING_PAYMENT: 'Chờ thanh toán',
  PAYMENT_EXPIRED: 'Hết hạn',
  PAYMENT_CANCELING: 'Đang kiểm tra hủy',
  PAYMENT_CANCELED: 'Đã hủy',
  PAYMENT_MISMATCH: 'Sai lệch',
  PAYMENT_RECONCILING: 'Đối soát',
  NOT_QUEUED: 'Chưa mua',
  QUEUED: 'Chờ mua',
  PURCHASING: 'Đang mua',
  PURCHASED: 'Đã mua',
  PURCHASE_FAILED: 'Mua thất bại',
  RECONCILING: 'Đối soát',
  NOT_READY: 'Chưa giao',
  DELIVERING: 'Đang giao',
  DELIVERED: 'Đã giao',
  DELIVERY_FAILED: 'Giao thất bại',
  DELIVERY_UNCERTAIN: 'Cần xác minh giao',
};

const REFUND_STATUS_LABELS: Record<string, string> = {
  REQUESTED: 'Đã tiếp nhận yêu cầu, chưa hoàn tiền',
  REVIEW: 'Đang xác minh, chưa hoàn tiền',
  PENDING_CONFIRMATION: 'Chờ xác minh khoản hoàn',
  REFUNDED: 'Đã xác minh hoàn tiền',
  REJECTED: 'Yêu cầu cần hỗ trợ thêm',
};

const PAYMENT_RESOLUTION_LABELS: Record<string, string> = {
  PAID: 'Đã thanh toán',
  PENDING_PAYMENT: 'Chờ thanh toán',
  PAYMENT_EXPIRED: 'Hết hạn',
  PAYMENT_RECONCILING: 'Đang đối soát',
  PAYMENT_MISMATCH: 'Cần kiểm tra',
  PAYMENT_CANCELING: 'Đang kiểm tra hủy',
  PAYMENT_CANCELED: 'Đã hủy',
};

const PURCHASE_RESOLUTION_LABELS: Record<string, string> = {
  PURCHASED: 'Đã mua',
  PURCHASING: 'Đang mua',
  QUEUED: 'Chờ mua',
  RECONCILING: 'Chưa xác minh',
  PURCHASE_FAILED: 'Mua thất bại',
  NOT_QUEUED: 'Chưa bắt đầu',
};

const DELIVERY_RESOLUTION_LABELS: Record<string, string> = {
  DELIVERED: 'Đã giao',
  DELIVERING: 'Đang giao',
  NOT_READY: 'Chưa giao',
  DELIVERY_FAILED: 'Giao thất bại',
  DELIVERY_UNCERTAIN: 'Cần xác minh giao',
};

function validateOrderLink(link: string) {
  const url = new URL(link);
  customerFrontendOrigin(url.origin);
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.pathname !== '/customer/orders/open' ||
    !/^#token=[A-Za-z0-9_-]{43}$/.test(url.hash) ||
    url.username ||
    url.password
  )
    throw new Error('INVALID_ORDER_LINK');
}

export function openOrder(publicCode: string, link: string, copyLink = false): Screen {
  validateOrderLink(link);
  const prefix = `📦 Đơn ${publicCode}\n\n${copyLink ? 'Sao chép link để mở đơn trong trình duyệt:' : 'Nhấn Mở đơn hoặc sao chép link riêng này:'}\n`;
  const keyboard = new InlineKeyboard();
  if (!copyLink) urlButton(keyboard, 'open', '📄 Mở đơn', link).row();
  copyButton(keyboard, 'copy', '📋 Sao chép mã đơn', publicCode).row();
  callbackButton(keyboard, 'order', '🔎 Kiểm tra trạng thái', `ordercheck:${publicCode}`);
  callbackButton(keyboard, 'order', '📦 Đơn hàng', 'orders');
  return {
    text: `${prefix}${link}\n\nLink dùng một lần trong 10 phút. Giữ riêng link này.`,
    entities: [
      { type: 'code', offset: '📦 Đơn '.length, length: publicCode.length },
      { type: 'code', offset: prefix.length, length: link.length },
    ],
    keyboard,
    persistent: true,
  };
}

export function orders(
  items: CustomerOrder[],
  links: Record<string, string> = {},
  copyLinks = false,
  pagination?: { page: number; hasNext: boolean },
): Screen {
  if (!items.length)
    return {
      text:
        pagination && pagination.page > 1
          ? 'Trang này không còn đơn hàng. Quay lại trang trước.'
          : copy('orders.empty'),
      keyboard:
        pagination && pagination.page > 1
          ? navigation(`orders:${pagination.page - 1}`)
          : callbackButton(
              callbackButton(new InlineKeyboard(), 'catalog', copy('menu.productsLabel'), 'cats:1'),
              'home',
              copy('menu.homeLabel'),
              'home',
            ),
      persistent: true,
    };
  let text = `${copy('orders.title')}${pagination ? ` · ${pagination.page}` : ''}\n`;
  const entities: MessageEntity[] = [];
  for (const o of items.slice(0, 10)) {
    text += `\n• Sản phẩm: ${clip(o.productTitle, copyLinks ? 60 : 90)}\n  Mã đơn: ${clip(o.publicCode, 40)}`;
    const code = clip(o.publicCode, 40);
    entities.push({ type: 'code', offset: text.length - code.length, length: code.length });
    const link = links[o.publicCode];
    if (link) {
      validateOrderLink(link);
      if (copyLinks) {
        text += '\n  Link mở đơn: ';
        entities.push({ type: 'code', offset: text.length, length: link.length });
        text += link;
      } else {
        text += ' | ';
        entities.push({
          type: 'text_link',
          offset: text.length,
          length: copy('orders.openLabel').length,
          url: link,
        });
        text += copy('orders.openLabel');
      }
    }
    text += `\n  Trạng thái: ${customerOrderStatusLabels[o.state]}\n  Thành tiền: ${vnd(o.amountVnd)} · SL: ${o.quantity}\n  Thời gian: ${formatBotTime(o.createdAt)}\n`;
    if (pagination && o.paymentState) {
      text += `  Thanh toán: ${ORDER_STAGE_LABELS[o.paymentState] ?? 'Cần hỗ trợ'} · Mua: ${ORDER_STAGE_LABELS[o.purchaseState ?? ''] ?? 'Cần hỗ trợ'} · Giao: ${ORDER_STAGE_LABELS[o.fulfillmentState ?? ''] ?? 'Cần hỗ trợ'}\n`;
    }
  }
  text += copyLinks
    ? '\nTelegram không mở được link tự động. Sao chép link ở trên để mở trong trình duyệt.'
    : `\n${copy('orders.footer')}`;
  if (pagination && items.some((o) => o.state === 'PENDING_PAYMENT'))
    text += `\n${copy('orders.pendingHint')}`;
  if (pagination && items.some((o) => o.state === 'DELIVERED'))
    text += `\n${copy('orders.deliveredHint')}`;
  if (!Object.keys(links).length)
    text += '\nChưa mở được trang chi tiết đơn. Dùng /support kèm mã đơn nếu cần hỗ trợ.';
  else text += '\nLink dùng một lần trong 10 phút. Lấy danh sách mới sẽ vô hiệu hóa link cũ.';
  if (text.length > 4096) throw new Error('ORDER_LIST_TOO_LONG');
  const keyboard = new InlineKeyboard();
  if (pagination && pagination.page > 1)
    callbackButton(keyboard, 'previous', '⬅️ Trang trước', `orders:${pagination.page - 1}`);
  if (pagination?.hasNext && pagination.page < 10000)
    callbackButton(keyboard, 'next', '➡️ Trang sau', `orders:${pagination.page + 1}`);
  if (keyboard.inline_keyboard.at(-1)?.length) keyboard.row();
  callbackButton(keyboard, 'support', copy('menu.supportLabel'), 'support');
  callbackButton(keyboard, 'home', copy('menu.homeLabel'), 'home');
  for (const o of items.slice(0, 10)) {
    const link = links[o.publicCode];
    const canCopyLink = copyLinks && link && link.length <= 256;
    const canCheck = Boolean(o.paymentState) && /^SS[A-Z0-9]{1,32}$/.test(o.publicCode);
    if (!(link && !copyLinks) && !canCopyLink && !canCheck) continue;
    keyboard.row();
    if (link && !copyLinks)
      urlButton(keyboard, 'open', `📄 ${copy('orders.openLabel')} ${o.publicCode}`, link);
    else if (canCopyLink) copyButton(keyboard, 'copy', `📋 Sao chép link ${o.publicCode}`, link);
    if (canCheck)
      callbackButton(keyboard, 'order', `🔎 Mở đơn ${o.publicCode}`, `ordercheck:${o.publicCode}`);
  }
  return { text, keyboard, entities, persistent: true };
}

export function orderResolution(
  order: {
    publicCode: string;
    paymentState: string;
    purchaseState: string;
    fulfillmentState: string;
    resolutionState: string;
    refundStatus: string | null;
    canRequestRefund: boolean;
    canCancel?: boolean;
    title?: string;
    amountVnd?: number;
    refundConsiderationAmountVnd?: number | null;
  },
  canOpen = false,
): Screen {
  const keyboard = new InlineKeyboard();
  copyButton(keyboard, 'copy', '📋 Sao chép mã đơn', order.publicCode).row();
  callbackButton(keyboard, 'order', '🔎 Kiểm tra trạng thái', `ordercheck:${order.publicCode}`);
  if (order.canCancel) {
    keyboard.row();
    callbackButton(keyboard, 'cancel', '❌ Hủy đơn', `ordercancel:${order.publicCode}`);
  }
  if (order.canRequestRefund) {
    keyboard.row();
    callbackButton(
      keyboard,
      'refund',
      '💸 Gửi yêu cầu hoàn tiền',
      `refundrequest:${order.publicCode}`,
    );
  }
  if (canOpen) {
    keyboard.row();
    callbackButton(keyboard, 'open', '📄 Mở đơn', `orderopen:${order.publicCode}`);
  }
  keyboard.row();
  callbackButton(keyboard, 'order', '📦 Đơn hàng', 'orders');
  callbackButton(keyboard, 'support', copy('menu.supportLabel'), 'support');
  return {
    text: `📦 Đơn ${order.publicCode}\n\nThanh toán: ${PAYMENT_RESOLUTION_LABELS[order.paymentState] ?? 'Cần hỗ trợ'}\nMua từ nguồn: ${PURCHASE_RESOLUTION_LABELS[order.purchaseState] ?? 'Cần hỗ trợ'}\nGiao hàng: ${DELIVERY_RESOLUTION_LABELS[order.fulfillmentState] ?? 'Cần hỗ trợ'}\n${order.refundStatus ? `Hoàn tiền: ${REFUND_STATUS_LABELS[order.refundStatus] ?? 'Đang kiểm tra'}\n` : ''}${order.refundConsiderationAmountVnd != null ? `Số tiền có thể xem xét: ${vnd(order.refundConsiderationAmountVnd)}\n` : ''}\n${order.paymentState === 'PAID' ? 'Bạn không cần thanh toán lại.' : order.paymentState === 'PAYMENT_CANCELED' ? 'Đơn đã hủy. QR cũ không còn hiệu lực.' : 'Chưa có xác nhận thanh toán thành công.'}${order.refundStatus && order.refundStatus !== 'REFUNDED' ? '\nYêu cầu hoàn tiền chưa phải là xác nhận tiền đã hoàn.' : ''}`,
    entities: [{ type: 'code', offset: '📦 Đơn '.length, length: order.publicCode.length }],
    keyboard,
    persistent: true,
  };
}

export function orderCancellationConfirmation(order: {
  publicCode: string;
  title?: string;
  amountVnd?: number;
}): Screen {
  const keyboard = new InlineKeyboard();
  callbackButton(
    keyboard,
    'cancel',
    '✅ Xác nhận hủy',
    `ordercancelconfirm:${order.publicCode}`,
  ).row();
  callbackButton(keyboard, 'back', '↩️ Giữ đơn', `ordercancelkeep:${order.publicCode}`).row();
  callbackButton(keyboard, 'order', '📦 Đơn hàng', 'orders');
  return {
    text: `❌ Hủy đơn ${order.publicCode}\n\n${clip(order.title ?? 'Sản phẩm', 180)}\nSố tiền: ${order.amountVnd == null ? 'Đang kiểm tra' : vnd(order.amountVnd)}\n\nBạn muốn hủy đơn này? Đơn chưa thanh toán sẽ không thể tiếp tục thanh toán sau khi hủy.`,
    keyboard,
    persistent: true,
  };
}

export function orderCancellationResult(
  order: { publicCode: string; paymentState: string },
  outcome: string,
): Screen {
  const keyboard = new InlineKeyboard();
  callbackButton(keyboard, 'order', '🔎 Xem lại đơn', `ordercheck:${order.publicCode}`).row();
  callbackButton(keyboard, 'order', '📦 Đơn hàng', 'orders');
  callbackButton(keyboard, 'home', '🏠 Menu chính', 'home');
  const text =
    outcome === 'CANCELED' || order.paymentState === 'PAYMENT_CANCELED'
      ? `✅ Đã hủy đơn ${order.publicCode}. QR cũ không còn hiệu lực. Nếu đã chuyển khoản, hãy kiểm tra lại đơn hoặc liên hệ hỗ trợ.`
      : outcome === 'PAID' || order.paymentState === 'PAID'
        ? `💳 Đơn ${order.publicCode} đã được thanh toán, không thể hủy tại đây. Hãy xem chi tiết đơn hoặc liên hệ hỗ trợ.`
        : outcome === 'EXPIRED'
          ? `⌛ Đơn ${order.publicCode} đã hết hạn thanh toán; trạng thái này khác với hủy đơn.`
          : `⚠️ Chưa thể xác nhận hủy đơn ${order.publicCode}. Hệ thống đang kiểm tra trạng thái thanh toán. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.`;
  return { text, keyboard, persistent: true };
}
