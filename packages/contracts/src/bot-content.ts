import { BOT_SUPPORT_TEXT } from './bot-ui.js';

export const botCommandRegistry = [
  { command: 'start', description: 'Trang chủ', aliases: [] },
  { command: 'menu', description: 'Menu cửa hàng', aliases: ['cancel'] },
  { command: 'products', description: 'Danh mục sản phẩm', aliases: ['danhmuc'] },
  { command: 'orders', description: 'Đơn hàng của tôi', aliases: ['donhang'] },
  { command: 'support', description: 'Hỗ trợ khách hàng', aliases: [] },
  { command: 'paysupport', description: 'Hỗ trợ thanh toán', aliases: [] },
  { command: 'help', description: 'Hướng dẫn sử dụng', aliases: [] },
  { command: 'terms', description: 'Điều khoản cửa hàng', aliases: [] },
] as const;

export type BotContentField = {
  key: string;
  description: string;
  type: 'text' | 'command_description';
  default: string;
  variables: string[];
  maxLength: number;
  editable: true;
};
const descriptions: Record<string, string> = {
  'store.name': 'Tên cửa hàng', 'welcome.title': 'Tiêu đề chào mừng', 'welcome.body': 'Nội dung chào mừng và menu chính',
  'menu.productsLabel': 'Nhãn nút sản phẩm', 'menu.ordersLabel': 'Nhãn nút đơn hàng', 'menu.supportLabel': 'Nhãn nút hỗ trợ',
  'menu.helpLabel': 'Nhãn nút hướng dẫn', 'menu.homeLabel': 'Nhãn nút menu chính',
  'orders.title': 'Tiêu đề danh sách đơn', 'orders.empty': 'Thông báo chưa có đơn', 'orders.footer': 'Hướng dẫn cuối danh sách',
  'orders.openLabel': 'Nhãn liên kết mở đơn', 'orders.pendingHint': 'Gợi ý cho đơn chờ thanh toán', 'orders.deliveredHint': 'Gợi ý cho đơn đã giao',
  'support.instructions': 'Thông tin liên hệ hỗ trợ', 'support.title': 'Tiêu đề hỗ trợ', 'support.paymentTitle': 'Tiêu đề hỗ trợ thanh toán',
  'help.body': 'Hướng dẫn sử dụng', 'terms.body': 'Điều khoản cửa hàng', 'catalog.empty': 'Thông báo danh mục trống',
  'errors.generic': 'Lỗi tạm thời', 'errors.stale': 'Nút hoặc sản phẩm không còn khả dụng', 'errors.draftExpired': 'Phiên chọn số lượng hết hạn',
};
const field = (
  key: string,
  value: string,
  maxLength: number,
  variables: string[] = [],
): BotContentField => ({
  key,
  description: descriptions[key] ?? `Mô tả menu /${key.split('.')[1]}`,
  type: 'text',
  default: value,
  variables,
  maxLength,
  editable: true,
});
export const botContentRegistry: BotContentField[] = [
  field('store.name', 'SumiStore', 80),
  field('welcome.title', '👋 Chào mừng đến {storeName}!', 150, ['storeName']),
  field(
    'welcome.body',
    'Chọn sản phẩm để xem giá và thông tin trước khi mua. Đã có đơn? Mở Đơn hàng để theo dõi.',
    700,
  ),
  field('menu.productsLabel', '🛍 Sản phẩm', 40),
  field('menu.ordersLabel', '📦 Đơn hàng', 40),
  field('menu.supportLabel', '💬 Hỗ trợ', 40),
  field('menu.helpLabel', 'ℹ️ Hướng dẫn', 40),
  field('menu.homeLabel', '🏠 Menu chính', 40),
  field('orders.title', '📦 Đơn hàng của bạn', 80),
  field(
    'orders.empty',
    '📦 Bạn chưa có đơn hàng được ghi nhận.\nChọn sản phẩm và số lượng để bắt đầu.',
    400,
  ),
  field('orders.footer', 'Bấm Mở đơn để xem trạng thái và tải sản phẩm (nếu đã giao).', 200),
  field('orders.openLabel', 'Mở đơn', 24),
  field(
    'orders.pendingHint',
    'Chỉ thanh toán đúng đơn, đúng hạn. Nếu đã chuyển khoản, dùng /paysupport.',
    200,
  ),
  field(
    'orders.deliveredHint',
    'Mở đơn để xem sản phẩm; chỉ đơn đủ điều kiện mới có nút tải ZIP.',
    200,
  ),
  field(
    'support.instructions',
    BOT_SUPPORT_TEXT,
    600,
  ),
  field('support.title', '💬 Hỗ trợ khách hàng', 80),
  field('support.paymentTitle', '💬 Hỗ trợ thanh toán', 80),
  field(
    'help.body',
    'ℹ️ Hướng dẫn mua hàng\n\n1. Chọn Sản phẩm → danh mục → sản phẩm.\n2. Đọc mô tả, thời hạn và điều kiện bảo hành.\n3. Chọn số lượng, kiểm tra tổng tiền và xác nhận tạo QR.\n4. Thanh toán đúng mã QR được gửi trong chat, đúng số tiền và thời hạn.\n5. Mở /orders để theo dõi thanh toán và giao hàng.\n\nNếu đã chuyển khoản nhưng đơn chưa cập nhật, dùng /paysupport và không thanh toán lại. /terms: điều khoản cửa hàng.',
    1600,
  ),
  field(
    'terms.body',
    'Chỉ chọn sản phẩm phù hợp nhu cầu và đọc kỹ mô tả, thời hạn sử dụng, điều kiện bảo hành. Không chia sẻ thông tin tài khoản nhạy cảm. Chính sách xử lý lỗi và hoàn tiền được hỗ trợ xem xét theo từng đơn; không cam kết hoàn tiền tự động.',
    2600,
  ),
  field(
    'catalog.empty',
    '🛍 Hiện chưa có sản phẩm được mở bán. Vui lòng quay lại sau hoặc liên hệ hỗ trợ.',
    400,
  ),
  field(
    'errors.generic',
    'Chưa tải được thông tin. Bạn có thể thử lại hoặc liên hệ hỗ trợ kèm mã đơn nếu có.',
    400,
  ),
  field(
    'errors.stale',
    'Sản phẩm không còn sẵn sàng hoặc nút đã cũ. Vui lòng chọn lại từ danh mục.',
    300,
  ),
  field(
    'errors.draftExpired',
    'Phiên chọn số lượng đã hết hạn hoặc nút đã cũ. Vui lòng chọn lại sản phẩm.',
    300,
  ),
  ...botCommandRegistry.map((c) => ({
    ...field(`commands.${c.command}.description`, c.description, 256),
    type: 'command_description' as const,
  })),
];
export type BotContentValues = Record<string, string>;
export type BotContentDto = {
  revision: number;
  updatedAt: string | null;
  fields: Array<BotContentField & { value: string; overridden: boolean }>;
};
export type BotContentPatch = { revision: number; values: BotContentValues };
export type BotContentReset = { revision: number; keys: string[]; confirm: true };
export type BotContentPreview = { key: string; value: string };
export type BotCommandSyncDto = {
  status: 'UNKNOWN' | 'SYNCED' | 'FAILED';
  revision: number | null;
  checkedAt: string | null;
  errorCode: string | null;
};
export type BotCommandsDto = {
  revision: number;
  commands: Array<{ command: string; description: string }>;
  scopes: string[];
  sync: BotCommandSyncDto;
};

export class BotContentError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}
export function validateBotText(key: string, value: unknown): string {
  const entry = botContentRegistry.find((f) => f.key === key);
  if (!entry || typeof value !== 'string' || !value.trim() || value.length > entry.maxLength)
    throw new BotContentError('BOT_CONTENT_INVALID_FIELD');
  // Plain text only: Telegram parse_mode is never enabled for configurable content.
  const unsafeCharacter = Array.from(value).some((character) => {
    const code = character.codePointAt(0)!;
    return (code < 0x20 && code !== 0x0a && code !== 0x0d) || code === 0x7f || (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) || character === '<' || character === '>';
  });
  if (
    unsafeCharacter ||
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value) ||
    (entry.type === 'command_description' && /[\r\n]/.test(value))
  )
    throw new BotContentError('BOT_CONTENT_UNSAFE_TEXT');
  const names = Array.from(value.matchAll(/\{([A-Za-z][A-Za-z0-9]*)\}/g), (m) => m[1]!);
  if (
    names.some((name) => !entry.variables.includes(name)) ||
    entry.variables.some((name) => !names.includes(name)) ||
    /[{}]/.test(value.replace(/\{[A-Za-z][A-Za-z0-9]*\}/g, ''))
  )
    throw new BotContentError('BOT_CONTENT_INVALID_VARIABLE');
  return value;
}
export function renderBotText(
  values: BotContentValues,
  key: string,
  variables: BotContentValues = {},
): string {
  const entry = botContentRegistry.find((f) => f.key === key);
  if (!entry) throw new BotContentError('BOT_CONTENT_INVALID_FIELD');
  const value = validateBotText(key, values[key] ?? entry.default);
  if (
    entry.variables.some((name) => typeof variables[name] !== 'string') ||
    Object.keys(variables).some((name) => !entry.variables.includes(name))
  )
    throw new BotContentError('BOT_CONTENT_INVALID_VARIABLE');
  return value.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (_match, name: string) => variables[name]!);
}
export function botCommands(values: BotContentValues = {}) {
  return botCommandRegistry.map((c) => ({
    command: c.command,
    description: renderBotText(values, `commands.${c.command}.description`),
  }));
}
