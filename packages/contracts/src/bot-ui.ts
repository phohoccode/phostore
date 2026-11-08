/** Telegram presentation only; no payment, ownership or order state lives here. */
export const BOT_SUPPORT = {
  telegram: '@phohoccode',
  url: 'https://t.me/phohoccode',
  email: 'phodev.test@gmail.com',
} as const;
export const BOT_SUPPORT_TEXT = `Telegram: ${BOT_SUPPORT.telegram}\nEmail: ${BOT_SUPPORT.email}`;

export const botButtonRegistry = {
  catalog: { icon: '🛍', style: 'primary' },
  category: { icon: '' },
  product: { icon: '' },
  buy: { icon: '🛒', style: 'primary' },
  quantity: { icon: '' },
  checkout: { icon: '✅', style: 'success' },
  cancel: { icon: '✖️', style: 'danger' },
  back: { icon: '⬅️' },
  home: { icon: '🏠' },
  next: { icon: '➡️' },
  previous: { icon: '⬅️' },
  order: { icon: '📦' },
  support: { icon: '💬' },
  help: { icon: 'ℹ️' },
  terms: { icon: '📋' },
  refresh: { icon: '🔄' },
  qr: { icon: '📷', style: 'primary' },
  copy: { icon: '📋' },
  open: { icon: '📄' },
  refund: { icon: '💸' },
} as const;
export type BotButtonSemantic = keyof typeof botButtonRegistry;
export type TelegramButtonStyle = 'primary' | 'success' | 'danger';
export type BotEmojiConfig = {
  /** Enable only after verifying real assets and the bot owner's entitlement. */
  enabled: boolean;
  ids: Partial<Record<BotButtonSemantic, string>>;
};
// One configuration for bot and worker. No real IDs have been supplied/verified.
export const BOT_EMOJI_CONFIG: BotEmojiConfig = { enabled: false, ids: {} };
export type BotButtonAction =
  { callback_data: string } | { url: string } | { copy_text: { text: string } };
export type BotButton = BotButtonAction & {
  text: string;
  style?: TelegramButtonStyle;
  icon_custom_emoji_id?: string;
};
export function botButton<A extends BotButtonAction>(
  key: BotButtonSemantic,
  label: string,
  action: A,
  emoji: BotEmojiConfig = BOT_EMOJI_CONFIG,
): A & { text: string; style?: TelegramButtonStyle; icon_custom_emoji_id?: string } {
  const spec = botButtonRegistry[key];
  const id = emoji.enabled ? emoji.ids[key] : undefined;
  const verifiedId = id && /^[1-9][0-9]{0,19}$/.test(id) ? id : undefined;
  const text = verifiedId
    ? label.replace(/^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\s]+/u, '').trim()
    : label.trim();
  if (!text) throw new Error('BOT_BUTTON_LABEL_EMPTY');
  if ('callback_data' in action) {
    const size = new TextEncoder().encode(action.callback_data).byteLength;
    if (size < 1 || size > 64) throw new Error('BOT_CALLBACK_TOO_LONG');
  }
  return {
    ...action,
    text,
    ...('style' in spec ? { style: spec.style } : {}),
    ...(verifiedId ? { icon_custom_emoji_id: verifiedId } : {}),
  };
}

export function neutralBotMarkup<T extends { inline_keyboard: Array<Array<{ text: string }>> }>(
  markup: T,
): T {
  return {
    ...markup,
    inline_keyboard: markup.inline_keyboard.map((row) =>
      row.map((button) => {
        const copy = { ...button } as typeof button & {
          style?: string;
          icon_custom_emoji_id?: string;
        };
        delete copy.style;
        delete copy.icon_custom_emoji_id;
        return copy;
      }),
    ),
  };
}
/** Retry decoration only after a confirmed Bot API rejection, never on timeout/5xx. */
export function decorationRejected(code: number, description: string): boolean {
  return (
    code === 400 &&
    /icon_custom_emoji_id|custom[ _]emoji|button[ _]style|style.*button/i.test(description)
  );
}
export const formatBotVnd = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
export const formatBotTime = (date: string | Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date(date))
    .replace(',', '');
