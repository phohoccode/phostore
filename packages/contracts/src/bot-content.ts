export const botCommandRegistry = [
  { command: 'start', description: 'Trang chủ', aliases: ['menu'] },
  { command: 'menu', description: 'Menu cửa hàng', aliases: ['cancel'] },
  { command: 'danhmuc', description: 'Danh mục sản phẩm', aliases: ['products'] },
  { command: 'donhang', description: 'Đơn hàng của tôi', aliases: [] },
  { command: 'orders', description: 'Tra cứu đơn hàng', aliases: ['donhang'] },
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
  field('store.name', 'Cửa hàng', 80),
  field('welcome.title', '👋 Chào mừng đến {storeName}!', 150, ['storeName']),
  field(
    'welcome.body',
    'Chọn danh mục để xem sản phẩm, số lượng và tổng tiền hoặc tra cứu đơn hàng của bạn.',
    700,
  ),
  field('menu.productsLabel', '🛍 Sản phẩm', 40),
  field('menu.ordersLabel', '📦 Đơn hàng', 40),
  field('menu.supportLabel', '💬 Hỗ trợ', 40),
  field('menu.helpLabel', 'ℹ️ Hướng dẫn', 40),
  field('menu.homeLabel', '🏠 Menu chính', 40),
  field('orders.title', '✨ ĐƠN MUA GẦN ĐÂY', 80),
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
    'Liên hệ quản trị cửa hàng để được hỗ trợ. Thông tin liên hệ đang được cập nhật.',
    600,
  ),
  field('support.title', '💬 Hỗ trợ khách hàng', 80),
  field('support.paymentTitle', '💬 Hỗ trợ thanh toán', 80),
  field(
    'help.body',
    'ℹ️ Hướng dẫn\n\n1. Chọn 🛍 Sản phẩm và danh mục.\n2. Xem thông tin, giá bán và tình trạng hàng.\n3. Bấm Mua ngay, chọn số lượng và kiểm tra tổng tiền.\n4. Khi nút Thanh toán sẵn sàng, làm theo hướng dẫn trên đơn.\n\nDùng /orders để xem đơn của bạn, /support để được hỗ trợ, /terms để đọc điều khoản.',
    1600,
  ),
  field(
    'terms.body',
    'Chỉ chọn sản phẩm phù hợp nhu cầu và đọc kỹ mô tả, thời hạn sử dụng, điều kiện bảo hành. Không chia sẻ thông tin tài khoản nhạy cảm. Chính sách xử lý lỗi và hoàn tiền được hỗ trợ xem xét theo từng đơn; không cam kết hoàn tiền tự động.',
    2600,
  ),
  field(
    'catalog.empty',
    '🛍 Cửa hàng đang chuẩn bị danh mục sản phẩm.\nHiện chưa có sản phẩm sẵn sàng. Bạn có thể quay lại sau hoặc liên hệ hỗ trợ.',
    400,
  ),
  field(
    'errors.generic',
    'Cửa hàng tạm thời chưa tải được thông tin. Vui lòng thử lại sau hoặc dùng /support.',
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
