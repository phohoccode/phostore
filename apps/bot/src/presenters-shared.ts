import { AsyncLocalStorage } from 'node:async_hooks';
import { InlineKeyboard, Keyboard } from 'grammy';
import type { MessageEntity } from 'grammy/types';
import {
  botButton,
  formatBotVnd,
  renderBotText,
  type BotButtonSemantic,
  type BotContentValues,
} from '@sumistore/contracts';

export const contentContext = new AsyncLocalStorage<BotContentValues>();
export const copy = (key: string, variables: BotContentValues = {}) =>
  renderBotText(contentContext.getStore() ?? {}, key, variables);

export type Screen = {
  text: string;
  keyboard: InlineKeyboard;
  /** Reply keyboards can only be attached to a newly sent message. */
  replyKeyboard?: Keyboard;
  entities?: MessageEntity[];
  /** Persistent messages stay available for later lookup and are never navigation anchors. */
  persistent?: boolean;
  navigationKind?:
    | 'HOME'
    | 'CATEGORIES'
    | 'PRODUCTS'
    | 'DETAIL'
    | 'QUANTITY'
    | 'CONFIRMATION'
    | 'NOTICE';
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

export const clip = (text: string, n: number) =>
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

export function errorScreen(retry?: string): Screen {
  const keyboard = new InlineKeyboard();
  if (retry) callbackButton(keyboard, 'refresh', '🔄 Thử lại', retry).row();
  else callbackButton(keyboard, 'order', '📦 Kiểm tra đơn hàng', 'orders').row();
  callbackButton(keyboard, 'support', copy('menu.supportLabel'), 'support');
  callbackButton(keyboard, 'home', copy('menu.homeLabel'), 'home');
  return { text: copy('errors.generic'), keyboard };
}
