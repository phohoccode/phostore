import { customerOrderStatusLabels, customerFrontendOrigin } from '@sumistore/customer';
import { InlineKeyboard, Keyboard } from 'grammy';
import type { MessageEntity } from 'grammy/types';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  botButton,
  BOT_SUPPORT,
  BOT_SUPPORT_TEXT,
  formatBotTime,
  formatBotVnd,
  renderBotText,
  type BotButtonSemantic,
  type BotContentValues,
} from '@sumistore/contracts';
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
  /** Reply keyboards can only be attached to a newly sent message. */
  replyKeyboard?: Keyboard;
  entities?: MessageEntity[];
  /** Persistent messages stay available for later lookup and are never navigation anchors. */
  persistent?: boolean;
  navigationKind?:
    'HOME' | 'CATEGORIES' | 'PRODUCTS' | 'DETAIL' | 'QUANTITY' | 'CONFIRMATION' | 'NOTICE';
};
export function callbackButton(
  keyboard: InlineKeyboard,
  key: BotButtonSemantic,
  label: string,
  callbackData: string,
): InlineKeyboard {
  return keyboard.add(botButton(key, label, { callback_data: callbackData }));
}
export function copyButton(
  keyboard: InlineKeyboard,
  key: BotButtonSemantic,
  label: string,
  value: string,
): InlineKeyboard {
  return keyboard.add(botButton(key, label, { copy_text: { text: value } }));
}
export function urlButton(
  keyboard: InlineKeyboard,
  key: BotButtonSemantic,
  label: string,
  url: string,
): InlineKeyboard {
  return keyboard.add(botButton(key, label, { url }));
}
export type StoreContent = { name: string; support: string; terms: string };
const clip = (text: string, n: number) =>
  text
    // eslint-disable-next-line no-control-regex -- intentionally strip control/bidi characters from text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .slice(0, n)
    .replace(/[\uD800-\uDBFF]$/, '');
export const vnd = formatBotVnd;
export function homeKeyboard() {
  const keyboard = new InlineKeyboard();
  callbackButton(keyboard, 'catalog', copy('menu.productsLabel'), 'cats:1');
  callbackButton(keyboard, 'order', copy('menu.ordersLabel'), 'orders').row();
  callbackButton(keyboard, 'support', copy('menu.supportLabel'), 'support');
  callbackButton(keyboard, 'help', copy('menu.helpLabel'), 'help').row();
  callbackButton(keyboard, 'terms', '📋 Điều khoản', 'terms');
  return keyboard;
}
export type ReplyKeyboardRoute = 'catalog' | 'orders' | 'support' | 'help' | 'terms' | 'home';
type ReplyKeyboardRouteDefinition = {
  route: ReplyKeyboardRoute;
  contentKey?: string;
  fallback: string;
};
const replyKeyboardRouteDefinitions: readonly ReplyKeyboardRouteDefinition[] = [
  { route: 'catalog', contentKey: 'menu.productsLabel', fallback: '🛍 Sản phẩm' },
  { route: 'orders', contentKey: 'menu.ordersLabel', fallback: '📦 Đơn hàng' },
  { route: 'support', contentKey: 'menu.supportLabel', fallback: '💬 Hỗ trợ' },
  { route: 'help', contentKey: 'menu.helpLabel', fallback: 'ℹ️ Hướng dẫn' },
  { route: 'terms', fallback: '📋 Điều khoản' },
  { route: 'home', contentKey: 'menu.homeLabel', fallback: '🏠 Menu chính' },
];
export function replyKeyboardRoutes(): ReadonlyArray<{
  route: ReplyKeyboardRoute;
  label: string;
  aliases: readonly string[];
}> {
  return replyKeyboardRouteDefinitions.map(({ route, contentKey, fallback }) => {
    const label = contentKey ? copy(contentKey) : fallback;
    return { route, label, aliases: label === fallback ? [] : [fallback] };
  });
}
export function replyKeyboardRoute(text: string): ReplyKeyboardRoute | undefined {
  for (const { route, label, aliases } of replyKeyboardRoutes())
    if (text === label || aliases.includes(text)) return route;
  return undefined;
}
export function replyKeyboard(labels = replyKeyboardRoutes().map(({ label }) => label)): Keyboard {
  const keyboard = new Keyboard();
  for (let index = 0; index < labels.length; index += 2) {
    keyboard.text(labels[index]!);
    if (labels[index + 1]) keyboard.text(labels[index + 1]!);
    if (index + 2 < labels.length) keyboard.row();
  }
  return keyboard.persistent().resized().oneTime(false).placeholder('Chọn lối tắt bên dưới');
}
export function navigation(back = 'cats:1') {
  const keyboard = new InlineKeyboard();
  if (back !== 'home') callbackButton(keyboard, 'back', '⬅️ Quay lại', back);
  callbackButton(keyboard, 'home', copy('menu.homeLabel'), 'home');
  return keyboard;
}
export const home = (content: StoreContent): Screen => ({
  navigationKind: 'HOME',
  text: `${copy('welcome.title', { storeName: clip(contentContext.getStore()?.['store.name'] ?? content.name, 80) })}\n\n${copy('welcome.body')}`,
  keyboard: homeKeyboard(),
  replyKeyboard: replyKeyboard(),
});
export const privateOnly = (): Screen => ({
  persistent: true,
  text: 'Mở cuộc trò chuyện riêng với bot để xem sản phẩm và đơn hàng của bạn.',
  keyboard: new InlineKeyboard([]),
});
export const empty = (): Screen => ({
  navigationKind: 'CATEGORIES',
  text: copy('catalog.empty'),
  keyboard: callbackButton(
    callbackButton(new InlineKeyboard(), 'support', '💬 Hỗ trợ', 'support'),
    'home',
    copy('menu.homeLabel'),
    'home',
  ),
});
export const CATEGORY_GRID_COLUMNS = 4;
export const CATEGORY_PAGE_SIZE = 45;
export function categories(items: CustomerCategory[], page: number): Screen {
  if (items.length === 0) return empty();
  const totalPages = Math.ceil(items.length / CATEGORY_PAGE_SIZE),
    safePage = Math.min(Math.max(1, Number.isSafeInteger(page) ? page : 1), totalPages);
  const keyboard = new InlineKeyboard();
  callbackButton(keyboard, 'catalog', '🛍 Tất cả sản phẩm', 'list:all:1').row();
  const pageItems = items.slice((safePage - 1) * CATEGORY_PAGE_SIZE, safePage * CATEGORY_PAGE_SIZE);
  const columns = pageItems.some((item) => Array.from(item.name).length > 14)
    ? 2
    : CATEGORY_GRID_COLUMNS;
  for (let index = 0; index < pageItems.length; index += columns) {
    for (const c of pageItems.slice(index, index + columns))
      callbackButton(keyboard, 'category', clip(c.name, 32), `list:${c.id}:1`);
    keyboard.row();
  }
  if (safePage > 1) callbackButton(keyboard, 'previous', '⬅️ Trang trước', `cats:${safePage - 1}`);
  if (safePage < totalPages)
    callbackButton(keyboard, 'next', '➡️ Trang sau', `cats:${safePage + 1}`);
  if (keyboard.inline_keyboard.at(-1)?.length) keyboard.row();
  callbackButton(keyboard, 'home', '🏠 Menu chính', 'home');
  return {
    text: `🛍 Danh mục sản phẩm · ${safePage}/${totalPages}\nChọn danh mục để xem giá bán và thông tin sản phẩm.`,
    navigationKind: 'CATEGORIES',
    keyboard,
  };
}
export function products(data: CustomerProductPage): Screen {
  if (data.total === 0 || data.items.length === 0)
    return {
      text: '🛍 Trang này chưa có sản phẩm đang mở bán. Bạn có thể quay lại hoặc chọn danh mục khác.',
      navigationKind: 'PRODUCTS',
      keyboard: navigation(
        data.page > 1 ? `list:${data.categoryId ?? 'all'}:${data.page - 1}` : 'cats:1',
      ),
    };
  const category = data.categoryId ?? 'all';
  const keyboard = new InlineKeyboard();
  for (const p of data.items)
    callbackButton(
      keyboard,
      'product',
      `${clip(p.title, 45)} · ${p.priceVnd === null ? 'Chưa có giá' : vnd(p.priceVnd)}`,
      `detail:${p.id}`,
    ).row();
  if (data.page > 1)
    callbackButton(keyboard, 'previous', '⬅️ Trang trước', `list:${category}:${data.page - 1}`);
  if (data.hasNext)
    callbackButton(keyboard, 'next', '➡️ Trang sau', `list:${category}:${data.page + 1}`);
  if (keyboard.inline_keyboard.at(-1)?.length) keyboard.row();
  callbackButton(keyboard, 'back', '⬅️ Danh mục', 'cats:1');
  callbackButton(keyboard, 'home', '🏠 Menu chính', 'home');
  return {
    text: `🛍 Sản phẩm · Trang ${data.page}/${Math.max(1, Math.ceil(data.total / data.pageSize))}\nChọn sản phẩm để xem chi tiết.`,
    navigationKind: 'PRODUCTS',
    keyboard,
  };
}
const stockText = {
  AVAILABLE: 'Đang cập nhật số lượng',
  LOW_STOCK: 'Số lượng còn ít',
  OUT_OF_STOCK: 'Tạm hết hàng',
  UNKNOWN: 'Đang cập nhật tình trạng hàng',
};
export function detail(p: CustomerProduct): Screen {
  const keyboard = new InlineKeyboard();
  if (p.canPreview && p.priceVnd !== null)
    callbackButton(keyboard, 'buy', '🛒 Mua ngay', `qty:${p.id}`).row();
  callbackButton(keyboard, 'back', '⬅️ Quay lại', `list:${p.categoryId ?? 'all'}:1`);
  callbackButton(keyboard, 'home', '🏠 Menu chính', 'home');
  if (!p.canPreview) {
    keyboard.row();
    callbackButton(keyboard, 'refresh', '🔄 Xem lại sản phẩm', `detail:${p.id}`);
    callbackButton(keyboard, 'support', '💬 Hỗ trợ', 'support');
  }
  const description = clip(
    p.description?.trim() || 'Thông tin sản phẩm đang được cửa hàng cập nhật.',
    2200,
  );
  const prefix = `🛍 ${clip(p.title, 200)}\n\n`;
  const truncated =
    (p.description?.length ?? 0) > 2200
      ? '\n… Mô tả đã rút gọn. Liên hệ hỗ trợ để xem đầy đủ trước khi mua.'
      : '';
  const price = `Giá: ${p.priceVnd === null ? 'Chưa có giá bán' : vnd(p.priceVnd)}`;
  const stock =
    p.availableStock != null && !['UNKNOWN', 'OUT_OF_STOCK'].includes(p.stockLabel)
      ? `Kho: ${p.availableStock}`
      : `Kho: ${stockText[p.stockLabel]}`;
  const infoStart = prefix.length;
  const stockStart = infoStart + price.length + 1;
  const descriptionStart = stockStart + stock.length + 2;
  const text = `${prefix}${price}\n${stock}\n\n${description}${truncated}\n\n${p.canPreview ? 'Đọc kỹ thời hạn và điều kiện bảo hành trước khi mua. Theo dõi giao hàng tại Đơn hàng sau khi thanh toán.' : p.stockLabel === 'OUT_OF_STOCK' ? 'Sản phẩm tạm hết hàng. Bạn có thể xem sản phẩm khác hoặc liên hệ hỗ trợ.' : p.stockLabel === 'UNKNOWN' ? 'Chưa xác minh được tồn kho. Vui lòng xem lại sau; hiện chưa thể mua sản phẩm này.' : 'Sản phẩm hiện chưa thể mua. Vui lòng xem lại sau hoặc liên hệ hỗ trợ.'}`;
  return {
    text,
    keyboard,
    navigationKind: 'DETAIL',
    entities: [
      // Keep the description entity first for compatibility with existing clients.
      { type: 'blockquote', offset: descriptionStart, length: description.length },
      { type: 'bold', offset: infoStart, length: price.length },
      { type: 'bold', offset: stockStart, length: stock.length },
    ],
  };
}
export function quantity(p: CustomerProduct, draft: ShoppingDraft, message?: string): Screen {
  const keyboard = new InlineKeyboard();
  const presets = [1, 2, 3, 4, 5].filter((value) => value <= p.quantityMax);
  for (const value of presets) {
    callbackButton(
      keyboard,
      'quantity',
      String(value),
      `q:${draft.token}:${draft.revision}:${value}`,
    );
    if (value % 2 === 0 || value === presets.at(-1)) keyboard.row();
  }
  if (p.quantityMax > 1)
    callbackButton(
      keyboard,
      'quantity',
      'Nhập số khác',
      `q:${draft.token}:${draft.revision}:custom`,
    ).row();
  callbackButton(keyboard, 'back', '⬅️ Quay lại', `detail:${p.id}`);
  callbackButton(keyboard, 'home', '🏠 Menu chính', 'home');
  return {
    navigationKind: 'QUANTITY',
    text: `${message ? `⚠️ ${message}\n\n` : ''}🛒 Chọn số lượng\n\n${clip(p.title, 200)}\nĐơn giá: ${p.priceVnd === null ? 'Chưa có giá bán' : vnd(p.priceVnd)}\n\n${draft.stage === 'CUSTOM' ? 'Gửi số lượng bằng tin nhắn, ví dụ: 6 hoặc 10.' : p.quantityMax > 1 ? 'Chọn số lượng bên dưới hoặc bấm Nhập số khác.' : 'Hiện có thể mua 1 sản phẩm. Chọn 1 để tiếp tục.'}\nSố lượng hợp lệ: 1–${p.quantityMax}. Phiên chọn có hiệu lực 10 phút.`,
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
  if (paymentEnabled)
    callbackButton(
      keyboard,
      'checkout',
      '✅ Xác nhận · Tạo QR',
      `q:${draft.token}:${draft.revision}:pay`,
    ).row();
  callbackButton(keyboard, 'quantity', 'Đổi số lượng', `q:${draft.token}:${draft.revision}:change`);
  callbackButton(keyboard, 'back', 'Quay lại', `detail:${p.productId}`);
  keyboard.row();
  callbackButton(keyboard, 'home', '🏠 Menu chính', 'home');
  if (!paymentEnabled) {
    keyboard.row();
    callbackButton(keyboard, 'order', '📦 Kiểm tra đơn hàng', 'orders');
    callbackButton(keyboard, 'support', '💬 Hỗ trợ', 'support');
  }
  return {
    navigationKind: 'CONFIRMATION',
    text: `${message ? `⚠️ ${message}\n\n` : ''}🧾 Xác nhận đơn hàng\n\n${clip(p.title, 200)}\nĐơn giá: ${vnd(p.unitPriceVnd)}\nSố lượng: ${p.quantity}\nTổng tiền: ${vnd(p.totalVnd)}\n\n${paymentEnabled ? 'Xác nhận để tạo đơn và nhận mã QR trong chat. Giá và tồn kho được kiểm tra lại trước khi tạo thanh toán.' : message ? 'Kiểm tra Đơn hàng trước khi thử lại. Nếu cần, liên hệ hỗ trợ kèm mã đơn.' : 'Thanh toán tạm thời chưa sẵn sàng. Chưa tạo đơn hàng, chưa thu tiền. Vui lòng quay lại sau hoặc liên hệ hỗ trợ.'}`,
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
  persistent: true,
});
export function support(content: StoreContent, payment = false): Screen {
  const keyboard = navigation('home');
  keyboard.row();
  urlButton(keyboard, 'support', '📞 Mở Telegram hỗ trợ', BOT_SUPPORT.url);
  const instructions = clip(
    contentContext.getStore()?.['support.instructions'] ?? content.support,
    600,
  );
  const detail = instructions === BOT_SUPPORT_TEXT ? '' : `\n\n${instructions}`;
  return {
    text: `${copy(payment ? 'support.paymentTitle' : 'support.title')}\n\n${BOT_SUPPORT_TEXT}${detail}\n\n${payment ? 'Nếu đã chuyển khoản nhưng đơn chưa cập nhật, cung cấp mã đơn cho hỗ trợ và không thanh toán lại; không gửi mật khẩu, OTP hay thông tin thẻ.' : 'Mô tả vấn đề và gửi mã đơn nếu có. Không gửi mật khẩu, OTP hay thông tin thẻ.'}`,
    keyboard,
    persistent: true,
  };
}
export const terms = (content: StoreContent): Screen => ({
  text: `📋 Điều khoản cửa hàng\n\n${clip(contentContext.getStore()?.['terms.body'] ?? content.terms, 2600)}\n\nTheo dõi trạng thái thanh toán và xử lý tại Đơn hàng. Liên hệ hỗ trợ kèm mã đơn nếu cần.`,
  keyboard: navigation('home'),
  persistent: true,
});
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
      const labels: Record<string, string> = {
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
      text += `  Thanh toán: ${labels[o.paymentState] ?? 'Cần hỗ trợ'} · Mua: ${labels[o.purchaseState ?? ''] ?? 'Cần hỗ trợ'} · Giao: ${labels[o.fulfillmentState ?? ''] ?? 'Cần hỗ trợ'}\n`;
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
  const refund: Record<string, string> = {
    REQUESTED: 'Đã tiếp nhận yêu cầu, chưa hoàn tiền',
    REVIEW: 'Đang xác minh, chưa hoàn tiền',
    PENDING_CONFIRMATION: 'Chờ xác minh khoản hoàn',
    REFUNDED: 'Đã xác minh hoàn tiền',
    REJECTED: 'Yêu cầu cần hỗ trợ thêm',
  };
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
  const paymentLabel: Record<string, string> = {
    PAID: 'Đã thanh toán',
    PENDING_PAYMENT: 'Chờ thanh toán',
    PAYMENT_EXPIRED: 'Hết hạn',
    PAYMENT_RECONCILING: 'Đang đối soát',
    PAYMENT_MISMATCH: 'Cần kiểm tra',
    PAYMENT_CANCELING: 'Đang kiểm tra hủy',
    PAYMENT_CANCELED: 'Đã hủy',
  };
  const purchaseLabel: Record<string, string> = {
    PURCHASED: 'Đã mua',
    PURCHASING: 'Đang mua',
    QUEUED: 'Chờ mua',
    RECONCILING: 'Chưa xác minh',
    PURCHASE_FAILED: 'Mua thất bại',
    NOT_QUEUED: 'Chưa bắt đầu',
  };
  const deliveryLabel: Record<string, string> = {
    DELIVERED: 'Đã giao',
    DELIVERING: 'Đang giao',
    NOT_READY: 'Chưa giao',
    DELIVERY_FAILED: 'Giao thất bại',
    DELIVERY_UNCERTAIN: 'Cần xác minh giao',
  };
  return {
    text: `📦 Đơn ${order.publicCode}\n\nThanh toán: ${paymentLabel[order.paymentState] ?? 'Cần hỗ trợ'}\nMua từ nguồn: ${purchaseLabel[order.purchaseState] ?? 'Cần hỗ trợ'}\nGiao hàng: ${deliveryLabel[order.fulfillmentState] ?? 'Cần hỗ trợ'}\n${order.refundStatus ? `Hoàn tiền: ${refund[order.refundStatus] ?? 'Đang kiểm tra'}\n` : ''}${order.refundConsiderationAmountVnd != null ? `Số tiền có thể xem xét: ${vnd(order.refundConsiderationAmountVnd)}\n` : ''}\n${order.paymentState === 'PAID' ? 'Bạn không cần thanh toán lại.' : order.paymentState === 'PAYMENT_CANCELED' ? 'Đơn đã hủy. QR cũ không còn hiệu lực.' : 'Chưa có xác nhận thanh toán thành công.'}${order.refundStatus && order.refundStatus !== 'REFUNDED' ? '\nYêu cầu hoàn tiền chưa phải là xác nhận tiền đã hoàn.' : ''}`,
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
export function errorScreen(retry?: string): Screen {
  const keyboard = new InlineKeyboard();
  if (retry) callbackButton(keyboard, 'refresh', '🔄 Thử lại', retry).row();
  else callbackButton(keyboard, 'order', '📦 Kiểm tra đơn hàng', 'orders').row();
  callbackButton(keyboard, 'support', copy('menu.supportLabel'), 'support');
  callbackButton(keyboard, 'home', copy('menu.homeLabel'), 'home');
  return { text: copy('errors.generic'), keyboard };
}
