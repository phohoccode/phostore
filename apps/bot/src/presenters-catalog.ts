import { InlineKeyboard } from 'grammy';
import { BOT_SUPPORT, BOT_SUPPORT_TEXT } from '@sumistore/contracts';
import type {
  CustomerCategory,
  CustomerPreview,
  CustomerProduct,
  CustomerProductPage,
  ShoppingDraft,
} from '@sumistore/customer';
import {
  callbackButton,
  clip,
  contentContext,
  copy,
  empty,
  navigation,
  urlButton,
  vnd,
  type Screen,
  type StoreContent,
} from './presenters-shared.js';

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
  const detailText = instructions === BOT_SUPPORT_TEXT ? '' : `\n\n${instructions}`;
  return {
    text: `${copy(payment ? 'support.paymentTitle' : 'support.title')}\n\n${BOT_SUPPORT_TEXT}${detailText}\n\n${payment ? 'Nếu đã chuyển khoản nhưng đơn chưa cập nhật, cung cấp mã đơn cho hỗ trợ và không thanh toán lại; không gửi mật khẩu, OTP hay thông tin thẻ.' : 'Mô tả vấn đề và gửi mã đơn nếu có. Không gửi mật khẩu, OTP hay thông tin thẻ.'}`,
    keyboard,
    persistent: true,
  };
}

export const terms = (content: StoreContent): Screen => ({
  text: `📋 Điều khoản cửa hàng\n\n${clip(contentContext.getStore()?.['terms.body'] ?? content.terms, 2600)}\n\nTheo dõi trạng thái thanh toán và xử lý tại Đơn hàng. Liên hệ hỗ trợ kèm mã đơn nếu cần.`,
  keyboard: navigation('home'),
  persistent: true,
});
