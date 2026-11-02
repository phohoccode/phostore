import { InlineKeyboard } from 'grammy';
import type {
  CustomerCategory,
  CustomerProduct,
  CustomerProductPage,
  CustomerOrder,
  CustomerPreview,
} from '@sumistore/customer';
export type Screen = { text: string; keyboard: InlineKeyboard };
export type StoreContent = { name: string; support: string; terms: string };
const clip = (text: string, n: number) =>
  text
    // eslint-disable-next-line no-control-regex -- intentionally strip control/bidi characters from text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .slice(0, n);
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
  text: `👋 Chào mừng đến ${clip(content.name, 80)}!\n\nChọn sản phẩm đã được cửa hàng duyệt hoặc tra cứu đơn hàng của bạn.\nℹ️ Thanh toán chưa được kích hoạt.`,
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
  if (p.canPreview && p.priceVnd !== null)
    keyboard.text('🛒 Mua ngay · Xem trước', `preview:${p.id}:1`).row();
  keyboard.text('⬅️ Quay lại', `list:${p.categoryId ?? 'all'}:1`).text('🏠 Menu chính', 'home');
  return {
    text: `🛍 ${clip(p.title, 200)}\n\n${clip(p.description ?? 'Thông tin sản phẩm đang được cửa hàng cập nhật.', 2200)}\n\n💵 Giá: ${p.priceVnd === null ? 'Chưa được cấu hình' : vnd(p.priceVnd)}\n📦 ${stockText[p.stockLabel]}\n${p.canPreview ? 'Bạn có thể xem trước số lượng và tổng tiền.' : 'Sản phẩm hiện chưa sẵn sàng. Vui lòng quay lại sau.'}\nℹ️ Thanh toán chưa được kích hoạt.`,
    keyboard,
  };
}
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
  text: `ℹ️ Hướng dẫn\n\n1. Chọn 🛍 Sản phẩm và danh mục.\n2. Xem thông tin, giá bán và tình trạng hàng.\n3. Nút Mua ngay mở bản xem trước.${testQr ? '\n4. Tại bản xem trước, Mua ngay · TEST QR tạo đơn thử và QR không dùng để chuyển khoản.' : ''}\n\nThanh toán và giao hàng thật chưa được kích hoạt. Không chuyển khoản theo yêu cầu từ tin nhắn lạ.\nDùng /orders để xem đơn của bạn, /support để được hỗ trợ, /terms để đọc điều khoản.`,
  keyboard: navigation('home'),
});
export const support = (content: StoreContent, payment = false): Screen => ({
  text: `${payment ? '💬 Hỗ trợ thanh toán' : '💬 Hỗ trợ khách hàng'}\n\n${clip(content.support, 300)}\n${payment ? 'Thanh toán chưa được kích hoạt. Nếu có vấn đề với giao dịch trước đây, hãy cung cấp mã đơn cho hỗ trợ; không gửi mật khẩu, OTP hay thông tin thẻ.' : 'Vui lòng mô tả vấn đề và mã đơn nếu có. Không gửi mật khẩu, OTP hay thông tin thẻ.'}`,
  keyboard: navigation('home'),
});
export const terms = (content: StoreContent): Screen => ({
  text: `📋 Điều khoản cửa hàng\n\n${clip(content.terms, 2600)}\n\nThanh toán và giao hàng chưa được kích hoạt trong phiên bản hiện tại.`,
  keyboard: navigation('home'),
});
const stateText = {
  EXPIRED: 'Hết hạn thanh toán',
  PENDING_PAYMENT: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  PROCESSING: 'Đang xử lý',
  DELIVERED: 'Đã giao',
  ATTENTION: 'Cần hỗ trợ',
};
export function orders(items: CustomerOrder[]): Screen {
  return {
    text: items.length
      ? `📦 Đơn hàng của bạn\n\n${items
          .slice(0, 10)
          .map(
            (o) =>
              `${clip(o.publicCode, 60)} · ${stateText[o.state]}\n${clip(o.productTitle, 100)} · SL ${o.quantity} · ${vnd(o.amountVnd)}`,
          )
          .join('\n\n')}\n\nHiển thị tối đa 10 đơn gần nhất. Liên hệ /support nếu cần tra cứu thêm.`
      : '📦 Bạn chưa có đơn hàng được ghi nhận.\nThanh toán chưa được kích hoạt. Cửa hàng không tạo đơn từ màn hình xem trước.',
    keyboard: navigation('home'),
  };
}
export const errorScreen = (): Screen => ({
  text: 'Cửa hàng tạm thời chưa tải được thông tin. Vui lòng thử lại sau hoặc dùng /support.',
  keyboard: navigation('home'),
});
