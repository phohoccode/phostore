import { customerOrderStatusLabels, customerFrontendOrigin } from '@sumistore/customer';
import { InlineKeyboard } from 'grammy';
import type { MessageEntity } from 'grammy/types';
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
    .text('🛍 Sản phẩm', 'cats:1')
    .text('📦 Đơn hàng', 'orders')
    .row()
    .text('💬 Hỗ trợ', 'support')
    .text('ℹ️ Hướng dẫn', 'help');
}
export function navigation(back = 'cats:1') {
  return new InlineKeyboard().text('⬅️ Quay lại', back).text('🏠 Menu chính', 'home');
}
export const home = (content: StoreContent): Screen => ({
  text: `👋 Chào mừng đến ${clip(content.name, 80)}!\n\nChọn danh mục để xem sản phẩm, số lượng và tổng tiền hoặc tra cứu đơn hàng của bạn.`,
  keyboard: homeKeyboard(),
});
export const empty = (): Screen => ({
  text: '🛍 Cửa hàng đang chuẩn bị danh mục sản phẩm.\nHiện chưa có sản phẩm sẵn sàng. Bạn có thể quay lại sau hoặc liên hệ hỗ trợ.',
  keyboard: navigation('home'),
});
export function categories(items: CustomerCategory[], page: number): Screen {
  if (items.length === 0) return empty();
  const size = 6,
    totalPages = Math.ceil(items.length / size),
    safePage = Math.min(page, totalPages);
  const keyboard = new InlineKeyboard().text('🛍 Tất cả sản phẩm', 'list:all:1').row();
  for (const c of items.slice((safePage - 1) * size, safePage * size))
    keyboard.text(`${clip(c.name, 45)} (${c.productCount})`, `list:${c.id}:1`).row();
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
  text: 'Phiên chọn số lượng đã hết hạn hoặc nút đã cũ. Vui lòng chọn lại sản phẩm.',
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
  text: 'Sản phẩm không còn sẵn sàng hoặc nút đã cũ. Vui lòng chọn lại từ danh mục.',
  keyboard: navigation('cats:1'),
});
export const help = (testQr = false): Screen => ({
  text: `ℹ️ Hướng dẫn\n\n1. Chọn 🛍 Sản phẩm và danh mục.\n2. Xem thông tin, giá bán và tình trạng hàng.\n3. Bấm Mua ngay, chọn số lượng và kiểm tra tổng tiền.\n4. Khi nút Thanh toán sẵn sàng, làm theo hướng dẫn trên đơn.${testQr ? '\n🧪 QR TEST không dùng để chuyển khoản.' : ''}\n\nChỉ thanh toán QR của đúng đơn và trong thời hạn. Đơn được cập nhật sau khi xác nhận thanh toán. Không chuyển khoản theo yêu cầu từ tin nhắn lạ.\nDùng /orders để xem đơn của bạn, /support để được hỗ trợ, /terms để đọc điều khoản.`,
  keyboard: navigation('home'),
});
export const support = (content: StoreContent, payment = false): Screen => ({
  text: `${payment ? '💬 Hỗ trợ thanh toán' : '💬 Hỗ trợ khách hàng'}\n\n${clip(content.support, 300)}\n${payment ? 'Nếu đã chuyển khoản nhưng đơn chưa cập nhật, hãy cung cấp mã đơn cho hỗ trợ và không thanh toán lại; không gửi mật khẩu, OTP hay thông tin thẻ.' : 'Vui lòng mô tả vấn đề và mã đơn nếu có. Không gửi mật khẩu, OTP hay thông tin thẻ.'}`,
  keyboard: navigation('home'),
});
export const terms = (content: StoreContent): Screen => ({
  text: `📋 Điều khoản cửa hàng\n\n${clip(content.terms, 2600)}\n\nTheo dõi trạng thái thanh toán và xử lý tại Đơn hàng. Liên hệ hỗ trợ kèm mã đơn nếu cần.`,
  keyboard: navigation('home'),
});
export function orders(
  items: CustomerOrder[],
  links: Record<string, string> = {},
  copyLinks = false,
): Screen {
  if (!items.length)
    return {
      text: '📦 Bạn chưa có đơn hàng được ghi nhận.\nChọn sản phẩm và số lượng để bắt đầu.',
      keyboard: navigation('home'),
    };
  let text = '✨ ĐƠN MUA GẦN ĐÂY\n';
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
    const link = links[o.publicCode];
    if (link) {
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
      if (copyLinks) {
        text += '\n  Link mở đơn: ';
        entities.push({ type: 'code', offset: text.length, length: link.length });
        text += link;
      } else {
        text += ' | ';
        entities.push({
          type: 'text_link',
          offset: text.length,
          length: 'Mở đơn'.length,
          url: link,
        });
        text += 'Mở đơn';
      }
    }
    text += `\n  Trạng thái: ${customerOrderStatusLabels[o.state]}\n  Thành tiền: ${vnd(o.amountVnd)} · SL: ${o.quantity}\n  Thời gian: ${date.format(new Date(o.createdAt)).replace(',', '')}\n`;
  }
  text += copyLinks
    ? '\nTelegram không nhận link này. Sao chép link để mở trong trình duyệt. Link localhost chỉ dùng trên máy chạy website.'
    : '\nBấm Mở đơn để xem trạng thái và tải sản phẩm (nếu đã giao).';
  if (!Object.keys(links).length)
    text += '\nTrang xem đơn đang được cấu hình. Vui lòng dùng /support nếu cần hỗ trợ.';
  else
    text += '\nLink dùng một lần trong 10 phút. Lấy danh sách mới sẽ vô hiệu hóa link cũ.';
  if (text.length > 4096) throw new Error('ORDER_LIST_TOO_LONG');
  return { text, keyboard: navigation('home'), entities };
}
export const errorScreen = (): Screen => ({
  text: 'Cửa hàng tạm thời chưa tải được thông tin. Vui lòng thử lại sau hoặc dùng /support.',
  keyboard: navigation('home'),
});
