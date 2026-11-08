import { customerOrderStatusLabels, customerFrontendOrigin } from '@sumistore/customer';
import { InlineKeyboard } from 'grammy';
import type { MessageEntity } from 'grammy/types';
import { AsyncLocalStorage } from 'node:async_hooks';
import { renderBotText, type BotContentValues } from '@sumistore/contracts';
export const contentContext = new AsyncLocalStorage<BotContentValues>();
const copy = (key: string, variables: BotContentValues = {}) =>
  renderBotText(contentContext.getStore() ?? {}, key, variables);
import type {
  CustomerCategory,
  CustomerProduct,
  CustomerProductPage,
  CustomerOrder,
  CustomerPreview,
  ShoppingDraft,
} from '@sumistore/customer';
export type Screen = {
  text: string;
  keyboard: InlineKeyboard;
  entities?: MessageEntity[];
};
export type StoreContent = { name: string; support: string; terms: string };
const clip = (text: string, n: number) =>
  text
    // eslint-disable-next-line no-control-regex -- intentionally strip control/bidi characters from text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .slice(0, n)
    .replace(/[\uD800-\uDBFF]$/, '');
export const vnd = (n: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(n);
export function homeKeyboard() {
  return new InlineKeyboard()
    .text(copy('menu.productsLabel'), 'cats:1')
    .text(copy('menu.ordersLabel'), 'orders')
    .row()
    .text(copy('menu.supportLabel'), 'support')
    .text(copy('menu.helpLabel'), 'help');
}
export function navigation(back = 'cats:1') {
  return new InlineKeyboard().text('⬅️ Quay lại', back).text(copy('menu.homeLabel'), 'home');
}
export const home = (content: StoreContent): Screen => ({
  text: `${copy('welcome.title', { storeName: clip(contentContext.getStore()?.['store.name'] ?? content.name, 80) })}\n\n${copy('welcome.body')}`,
  keyboard: homeKeyboard(),
});
export const empty = (): Screen => ({
  text: copy('catalog.empty'),
  keyboard: navigation('home'),
});
export const CATEGORY_GRID_COLUMNS = 4;
export const CATEGORY_PAGE_SIZE = 45;
export function categories(items: CustomerCategory[], page: number): Screen {
  if (items.length === 0) return empty();
  const totalPages = Math.ceil(items.length / CATEGORY_PAGE_SIZE),
    safePage = Math.min(page, totalPages);
  const keyboard = new InlineKeyboard().text('🛍 Tất cả sản phẩm', 'list:all:1').row();
  const pageItems = items.slice((safePage - 1) * CATEGORY_PAGE_SIZE, safePage * CATEGORY_PAGE_SIZE);
  for (let index = 0; index < pageItems.length; index += CATEGORY_GRID_COLUMNS) {
    for (const c of pageItems.slice(index, index + CATEGORY_GRID_COLUMNS))
      keyboard.text(clip(c.name, 32), `list:${c.id}:1`);
    keyboard.row();
  }
  if (safePage > 1) keyboard.text('⬅️ Trang trước', `cats:${safePage - 1}`);
  if (safePage < totalPages) keyboard.text('Trang sau ➡️', `cats:${safePage + 1}`);
  keyboard.row().text('🏠 Menu chính', 'home');
  return {
    text: `🛍 Danh mục sản phẩm · ${safePage}/${totalPages}\nChọn danh mục để xem giá bán và thông tin sản phẩm.`,
    keyboard,
  };
}
export function products(data: CustomerProductPage): Screen {
  if (data.total === 0 || data.items.length === 0)
    return {
      text: '🛍 Chưa có sản phẩm sẵn sàng ở trang này. Vui lòng chọn lại danh mục.',
      keyboard: navigation('cats:1'),
    };
  const category = data.categoryId ?? 'all';
  const keyboard = new InlineKeyboard();
  for (const p of data.items)
    keyboard
      .text(
        `${clip(p.title, 45)} · ${p.priceVnd === null ? 'Chưa có giá' : vnd(p.priceVnd)}`,
        `detail:${p.id}`,
      )
      .row();
  if (data.page > 1) keyboard.text('⬅️ Trang trước', `list:${category}:${data.page - 1}`);
  if (data.hasNext) keyboard.text('Trang sau ➡️', `list:${category}:${data.page + 1}`);
  keyboard.row().text('⬅️ Danh mục', 'cats:1').text('🏠 Menu chính', 'home');
  return {
    text: `🛍 Sản phẩm · Trang ${data.page}/${Math.max(1, Math.ceil(data.total / data.pageSize))}\nChọn sản phẩm để xem chi tiết.`,
    keyboard,
  };
}
const stockText = {
  AVAILABLE: 'Còn hàng',
  LOW_STOCK: 'Số lượng còn ít',
  OUT_OF_STOCK: 'Tạm hết hàng',
  UNKNOWN: 'Đang cập nhật tình trạng hàng',
};
export function detail(p: CustomerProduct): Screen {
  const keyboard = new InlineKeyboard();
  if (p.canPreview && p.priceVnd !== null) keyboard.text('🛒 Mua ngay', `qty:${p.id}`).row();
  keyboard.text('⬅️ Quay lại', `list:${p.categoryId ?? 'all'}:1`).text('🏠 Menu chính', 'home');
  const description = clip(
    p.description?.trim() || 'Thông tin sản phẩm đang được cửa hàng cập nhật.',
    2200,
  );
  const prefix = `🛍 ${clip(p.title, 200)}\n\n`;
  const truncated =
    (p.description?.length ?? 0) > 2200
      ? '\n… Mô tả đã rút gọn. Liên hệ hỗ trợ để xem đầy đủ trước khi mua.'
      : '';
  const text = `${prefix}${description}${truncated}\n\n💵 Giá: ${p.priceVnd === null ? 'Chưa được cấu hình' : vnd(p.priceVnd)}\n📦 ${stockText[p.stockLabel]}${p.availableStock == null ? '' : ` · ${p.availableStock} sản phẩm`}\n${p.canPreview ? 'Đọc kỹ mô tả và điều kiện bảo hành trước khi mua. Hàng được giao trong chat riêng sau khi thanh toán được xác nhận.' : 'Sản phẩm hiện chưa sẵn sàng. Vui lòng quay lại sau.'}`;
  const start = prefix.length;
  return {
    text,
    keyboard,
    ...(start >= 0
      ? { entities: [{ type: 'blockquote', offset: start, length: description.length }] }
      : {}),
  };
}
export function quantity(p: CustomerProduct, draft: ShoppingDraft, message?: string): Screen {
  const keyboard = new InlineKeyboard();
  for (const value of [1, 2, 3, 4, 5]) {
    keyboard.text(`📌 ${value}`, `q:${draft.token}:${draft.revision}:${value}`);
    if (value % 2 === 0 || value === 5) keyboard.row();
  }
  keyboard.text('📌 Số khác', `q:${draft.token}:${draft.revision}:custom`).row();
  keyboard.text('⬅️ Quay lại', `detail:${p.id}`).text('🏠 Menu chính', 'home');
  return {
    text: `${message ? `⚠️ ${message}\n\n` : ''}🛒 Chọn số lượng\n\n${clip(p.title, 200)}\nGiá mỗi sản phẩm: ${p.priceVnd === null ? 'Chưa cấu hình' : vnd(p.priceVnd)}\n${draft.stage === 'CUSTOM' ? 'Nhập số lượng bằng tin nhắn, ví dụ: 6 hoặc 10.' : 'Chọn nhanh 1–5 hoặc bấm Số khác rồi nhập số nguyên dương.'}\nHiện có thể chọn từ 1 đến ${p.quantityMax}. Phiên có hiệu lực 10 phút.\n\nChưa tạo đơn hàng và chưa thu tiền.`,
    keyboard,
  };
}
export function confirmation(
  p: CustomerPreview,
  draft: ShoppingDraft,
  paymentEnabled: boolean,
  message?: string,
): Screen {
  const keyboard = new InlineKeyboard();
  if (paymentEnabled) keyboard.text('Thanh toán', `q:${draft.token}:${draft.revision}:pay`).row();
  keyboard
    .text('Đổi số lượng', `q:${draft.token}:${draft.revision}:change`)
    .text('Quay lại', `detail:${p.productId}`)
    .row()
    .text('🏠 Menu chính', 'home');
  return {
    text: `${message ? `⚠️ ${message}\n\n` : ''}🧾 Xác nhận đơn hàng\n\n${clip(p.title, 200)}\nĐơn giá: ${vnd(p.unitPriceVnd)}\nSố lượng: ${p.quantity}\nTổng tiền: ${vnd(p.totalVnd)}\n\nChưa tạo đơn hàng, chưa thu tiền. Giá và tồn kho sẽ được kiểm tra lại.\n${paymentEnabled ? '' : 'Thanh toán tạm thời chưa sẵn sàng. Vui lòng quay lại sau hoặc liên hệ hỗ trợ.'}`,
    keyboard,
  };
}
export const expiredDraft = (): Screen => ({
  text: copy('errors.draftExpired'),
  keyboard: navigation(),
});
export const wallet = (): Screen => ({
  text: 'Cửa hàng chưa hỗ trợ ví VNĐ hoặc nạp tiền trong Bot. Vui lòng chọn sản phẩm và thanh toán theo từng đơn khi có hướng dẫn.',
  keyboard: navigation('home'),
});
export function preview(p: CustomerPreview, testQr = false): Screen {
  return {
    text: `🛒 Xem trước đơn hàng\n\n${clip(p.title, 200)}\nSố lượng: ${p.quantity}\nĐơn giá: ${vnd(p.unitPriceVnd)}\nTổng dự kiến: ${vnd(p.totalVnd)}\n\n${testQr ? '🧪 Có thể tạo đơn và ảnh QR TEST ở bước tiếp theo. Chưa tạo đơn, chưa thu tiền. QR không dùng để chuyển khoản; chưa mở thanh toán và giao hàng thật.' : 'ℹ️ Thanh toán chưa được kích hoạt.\nChưa tạo đơn hàng, chưa thu tiền. Giá và tình trạng hàng sẽ được kiểm tra lại khi cửa hàng mở thanh toán.'}`,
    keyboard: navigation(`detail:${p.productId}`),
  };
}
export const unavailable = (): Screen => ({
  text: copy('errors.stale'),
  keyboard: navigation('cats:1'),
});
export const help = (testQr = false): Screen => ({
  text: `${copy('help.body')}${testQr ? '\nQR TEST không dùng để chuyển khoản.' : ''}\n\nChỉ thanh toán QR của đúng đơn và trong thời hạn. Không gửi mật khẩu hay OTP; không chuyển khoản theo tin nhắn lạ.`,
  keyboard: navigation('home'),
});
export const support = (content: StoreContent, payment = false): Screen => ({
  text: `${copy(payment ? 'support.paymentTitle' : 'support.title')}\n\n${clip(contentContext.getStore()?.['support.instructions'] ?? content.support, 600)}\n${payment ? 'Nếu đã chuyển khoản nhưng đơn chưa cập nhật, hãy cung cấp mã đơn cho hỗ trợ và không thanh toán lại; không gửi mật khẩu, OTP hay thông tin thẻ.' : 'Vui lòng mô tả vấn đề và mã đơn nếu có. Không gửi mật khẩu, OTP hay thông tin thẻ.'}`,
  keyboard: navigation('home'),
});
export const terms = (content: StoreContent): Screen => ({
  text: `📋 Điều khoản cửa hàng\n\n${clip(contentContext.getStore()?.['terms.body'] ?? content.terms, 2600)}\n\nTheo dõi trạng thái thanh toán và xử lý tại Đơn hàng. Liên hệ hỗ trợ kèm mã đơn nếu cần.`,
  keyboard: navigation('home'),
});
function validateOrderLink(link: string) {
  const url = new URL(link);
  customerFrontendOrigin(url.origin);
  if (!['https:', 'http:'].includes(url.protocol) ||
      url.pathname !== '/customer/orders/open' ||
      !/^#token=[A-Za-z0-9_-]{43}$/.test(url.hash) || url.username || url.password)
    throw new Error('INVALID_ORDER_LINK');
}

export function openOrder(publicCode: string, link: string, copyLink = false): Screen {
  validateOrderLink(link);
  const prefix = `📦 Đơn ${publicCode}\n\nSao chép link để mở đơn trong trình duyệt:\n`;
  const keyboard = new InlineKeyboard();
  if (!copyLink) keyboard.url('📄 Mở đơn', link).row();
  return {
    text: `${prefix}${link}\n\nLink dùng một lần trong 10 phút. Giữ riêng link này.`,
    entities: [
      { type: 'code', offset: '📦 Đơn '.length, length: publicCode.length },
      { type: 'code', offset: prefix.length, length: link.length },
    ],
    keyboard: keyboard.copyText('📋 Sao chép mã đơn', publicCode).row()
      .text('🔎 Kiểm tra trạng thái', `ordercheck:${publicCode}`).text('📦 Đơn hàng', 'orders'),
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
      keyboard: navigation(
        pagination && pagination.page > 1 ? `orders:${pagination.page - 1}` : 'home',
      ),
    };
  let text = `${copy('orders.title')}${pagination ? ` · ${pagination.page}` : ''}\n`;
  const entities: MessageEntity[] = [];
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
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
    text += `\n  Trạng thái: ${customerOrderStatusLabels[o.state]}\n  Thành tiền: ${vnd(o.amountVnd)} · SL: ${o.quantity}\n  Thời gian: ${date.format(new Date(o.createdAt)).replace(',', '')}\n`;
    if (pagination && o.paymentState) {
      const labels: Record<string, string> = {
        PAID: 'Đã thanh toán',
        PENDING_PAYMENT: 'Chờ thanh toán',
        PAYMENT_EXPIRED: 'Hết hạn',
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
      text += `  Thanh toán: ${labels[o.paymentState] ?? 'Cần hỗ trợ'} · Mua: ${labels[o.purchaseState ?? ''] ?? 'Cần hỗ trợ'} · Giao: ${labels[o.fulfillmentState ?? ''] ?? 'Cần hỗ trợ'}\n`;
    }
  }
  text += copyLinks
    ? '\nTelegram không nhận link này. Sao chép link để mở trong trình duyệt. Link localhost chỉ dùng trên máy chạy website.'
    : `\n${copy('orders.footer')}`;
  if (pagination && items.some((o) => o.state === 'PENDING_PAYMENT'))
    text += `\n${copy('orders.pendingHint')}`;
  if (pagination && items.some((o) => o.state === 'DELIVERED'))
    text += `\n${copy('orders.deliveredHint')}`;
  if (!Object.keys(links).length)
    text += '\nTrang xem đơn đang được cấu hình. Vui lòng dùng /support nếu cần hỗ trợ.';
  else text += '\nLink dùng một lần trong 10 phút. Lấy danh sách mới sẽ vô hiệu hóa link cũ.';
  if (text.length > 4096) throw new Error('ORDER_LIST_TOO_LONG');
  const keyboard = new InlineKeyboard();
  if (pagination && pagination.page > 1)
    keyboard.text('⬅️ Trang trước', `orders:${pagination.page - 1}`);
  if (pagination?.hasNext && pagination.page < 10000)
    keyboard.text('Trang sau ➡️', `orders:${pagination.page + 1}`);
  keyboard.row().text(copy('menu.supportLabel'), 'support').text(copy('menu.homeLabel'), 'home');
  for (const o of items.slice(0, 10)) {
    keyboard.row().copyText(`📋 Sao chép ${o.publicCode}`, o.publicCode);
    if (o.paymentState === 'PAID' && /^SS[A-Z0-9]{1,32}$/.test(o.publicCode))
      keyboard.row().text(`🔎 ${o.publicCode}`, `ordercheck:${o.publicCode}`);
  }
  return { text, keyboard, entities };
}
export function orderResolution(order: {
  publicCode: string; paymentState: string; purchaseState: string; fulfillmentState: string;
  resolutionState: string; refundStatus: string | null; canRequestRefund: boolean; refundConsiderationAmountVnd?: number | null;
}, canOpen = false): Screen {
  const refund: Record<string, string> = {
    REQUESTED: 'Đã tiếp nhận yêu cầu, chưa hoàn tiền', REVIEW: 'Đang xác minh, chưa hoàn tiền',
    PENDING_CONFIRMATION: 'Chờ xác minh khoản hoàn', REFUNDED: 'Đã xác minh hoàn tiền',
    REJECTED: 'Yêu cầu cần hỗ trợ thêm',
  };
  const keyboard = new InlineKeyboard().copyText('📋 Sao chép mã đơn', order.publicCode).row()
    .text('🔎 Kiểm tra trạng thái', `ordercheck:${order.publicCode}`);
  if (order.canRequestRefund) keyboard.row().text('💸 Yêu cầu hoàn tiền', `refundrequest:${order.publicCode}`);
  if (canOpen) keyboard.row().text('📄 Mở đơn', `orderopen:${order.publicCode}`);
  keyboard.row().text('📦 Đơn hàng', 'orders').text(copy('menu.supportLabel'), 'support');
  return {
    text: `📦 Đơn ${order.publicCode}\nThanh toán: ${order.paymentState === 'PAID' ? 'Đã thanh toán' : 'Chưa xác nhận'}\nMua từ nguồn: ${order.purchaseState === 'PURCHASED' ? 'Đã mua' : order.purchaseState === 'RECONCILING' ? 'Đang đối soát' : 'Chưa xác minh'}\nGiao hàng: ${order.fulfillmentState === 'DELIVERED' ? 'Đã giao' : order.fulfillmentState === 'DELIVERING' ? 'Đang giao' : 'Chưa giao'}\n${order.refundStatus ? `Hoàn tiền: ${refund[order.refundStatus] ?? 'Đang kiểm tra'}\n` : ''}${order.refundConsiderationAmountVnd != null ? `Số tiền dự kiến xem xét: ${vnd(order.refundConsiderationAmountVnd)}\n` : ''}\n${order.paymentState === 'PAID' ? 'Bạn không cần thanh toán lại.' : ''}\nTrạng thái được đọc từ hệ thống. Chưa xác minh được kết quả mới từ nhà cung cấp.`,
    entities: [{ type: 'code', offset: '📦 Đơn '.length, length: order.publicCode.length }],
    keyboard,
  };
}
export const errorScreen = (): Screen => ({
  text: copy('errors.generic'),
  keyboard: navigation('home'),
});
