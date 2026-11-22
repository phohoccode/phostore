import { randomUUID, timingSafeEqual } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { z } from 'zod';
import { renderBotText } from '@sumistore/contracts';
import QRCode from 'qrcode';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { TelegramWriteDatabaseService } from '../../common/database/telegram-write-database.service.js';
import { DatabaseService } from '../../common/database/database.service.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { CheckoutQuoteService } from '../checkout/checkout-quote.service.js';
import { CheckoutWriteService } from '../checkout/checkout-write.service.js';
import { PaymentV2Service } from '../payments/payment-service.js';
import { CatalogReadService } from '../catalog/catalog-read.service.js';
import { CustomerRefundService } from '../refunds/customer-refund.service.js';
import { FulfillmentV2Service } from '../fulfillment/fulfillment.service.js';
import { TelegramLinkService } from './telegram-link.service.js';
import { CheckoutError, PaymentV2Error } from '../../common/filters/http-errors.js';

const updateSchema = z
  .object({
    update_id: z.number().int().nonnegative(),
    message: z
      .object({
        message_id: z.number().int().positive(),
        chat: z.object({ id: z.number().int() }).passthrough(),
        from: z.object({
          id: z.number().int().positive(),
          username: z.string().max(64).optional(),
          first_name: z.string().max(256).optional(),
          last_name: z.string().max(256).optional(),
        }).passthrough().optional(),
        text: z.string().max(4096).optional(),
      })
      .passthrough()
      .optional(),
    callback_query: z
      .object({
        id: z.string().min(1).max(256),
        from: z.object({ id: z.number().int().positive() }).passthrough(),
        message: z
          .object({
            chat: z.object({ id: z.number().int() }).passthrough(),
            message_id: z.number().int().positive(),
          })
          .passthrough()
          .optional(),
        data: z.string().max(256).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();
type Update = z.infer<typeof updateSchema>;
type Navigation = { chatId: string; ownerId: string; updateId: number };
function commandOf(text: string) {
  const [name, payload] = text.split(/\s+/, 2);
  return { name, command: name?.toLowerCase().replace(/@[a-z0-9_]+$/, ''), payload };
}
function isLinkCommand(command: string | undefined, payload: string | undefined) {
  return (command === '/start' || command === '/menu') && Boolean(payload?.startsWith('link_'));
}
const webhookInfo = z.object({ url: z.string() });
const historicalOrderAction = /^(?:notice:)?(ordercheck|orderopen|refundrequest):(SS[A-Z0-9]{1,32})$/;
const nativeCallback = /^(?:home|products|(?:cats|orders)(?::[1-9][0-9]{0,3})?|help|terms|support|paysupport|notice:support|(?:product|quantity|confirm|paycheck|payqr|paycancel|paycancelconfirm|refundrequest|delivery|order):[0-9a-f-]{36}|list:(?:all|[0-9a-f-]{36}):[1-9][0-9]{0,3}|checkout:[0-9a-f-]{36}:(?:[1-9][0-9]?|100))$/i;

class TelegramApiError extends Error {
  constructor(
    readonly status: number,
    readonly retrySeconds: number,
  ) {
    super('TELEGRAM_REQUEST_FAILED');
  }
}

@Injectable()
export class TelegramService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(TelegramService.name);
  private readonly stopping = new AbortController();
  private pollingTask: Promise<void> | undefined;
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(TelegramWriteDatabaseService) private readonly writer: TelegramWriteDatabaseService,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(CheckoutQuoteService) private readonly quotes: CheckoutQuoteService,
    @Inject(CheckoutWriteService) private readonly checkout: CheckoutWriteService,
    @Inject(PaymentV2Service) private readonly payments: PaymentV2Service,
    @Inject(CatalogReadService) private readonly catalog: CatalogReadService,
    @Inject(CustomerRefundService) private readonly refunds: CustomerRefundService,
    @Inject(FulfillmentV2Service) private readonly fulfillment: FulfillmentV2Service,
    @Inject(TelegramLinkService) private readonly links: TelegramLinkService,
  ) {}

  async onApplicationBootstrap() {
    if (!this.config.API_V2_TELEGRAM_POLLING_ENABLED) return;
    if (this.config.API_V2_TELEGRAM_UPDATE_MODE !== 'polling')
      throw new Error('TELEGRAM_POLLING_MODE_INVALID');
    const release = await this.writer.lockPolling(this.config.API_V2_TELEGRAM_BOT_TOKEN!, () =>
      this.stopping.abort(),
    );
    try {
      const info = webhookInfo.safeParse(
        await this.telegram('getWebhookInfo', {}, this.stopping.signal),
      );
      if (!info.success) throw new Error('TELEGRAM_WEBHOOK_STATUS_UNAVAILABLE');
      if (info.data.url) throw new Error('TELEGRAM_WEBHOOK_CONFLICT');
    } catch (error) {
      await release();
      throw error;
    }
    this.pollingTask = this.poll(this.stopping.signal)
      .catch(() => {
        this.logger.error('TELEGRAM_POLLING_STOPPED');
      })
      .finally(release);
  }

  async beforeApplicationShutdown() {
    this.stopping.abort();
    await this.pollingTask;
  }

  async receive(secret: string | undefined, body: unknown) {
    this.verifySecret(secret);
    const update = updateSchema.safeParse(body);
    if (!update.success) throw new BadRequestException('INVALID_TELEGRAM_UPDATE');
    return this.accept(update.data);
  }

  private async accept(update: Update) {
    const identity = this.identity(update);
    if (!identity) return { ok: true, accepted: false, duplicate: false };
    const claimed = await this.writer.transaction(async (db) => {
      const result = await db.query(
        `INSERT INTO api_v2_telegram_updates(chat_id,owner_telegram_id,update_id)
         VALUES($1,$2,$3)
         ON CONFLICT(chat_id,owner_telegram_id)
         DO UPDATE SET update_id=EXCLUDED.update_id,updated_at=now()
         WHERE api_v2_telegram_updates.update_id<EXCLUDED.update_id
            OR api_v2_telegram_updates.updated_at<clock_timestamp()-interval '6 days'
         RETURNING update_id`,
        [identity.chatId, identity.ownerId, update.update_id],
      );
      if (!result.rows.length) return false;
      const { command, payload } = commandOf(update.message?.text?.trim() ?? '');
      if (!isLinkCommand(command, payload))
        await this.ensureBotIdentity(db, identity.ownerId, update.message?.from);
      await db.query(
        `INSERT INTO api_v2_telegram_sessions(chat_id,owner_telegram_id,screen_kind,active,updated_at)
         VALUES($1,$2,'HOME',true,now())
         ON CONFLICT(chat_id,owner_telegram_id) DO UPDATE SET active=true,updated_at=now()`,
        [identity.chatId, identity.ownerId],
      );
      return true;
    });
    if (claimed) await this.dispatch({ ...identity, updateId: update.update_id }, update);
    return { ok: true, accepted: true, duplicate: !claimed };
  }

  private async ensureBotIdentity(
    db: ReadExecutor,
    ownerId: string,
    profile: { username?: string | undefined; first_name?: string | undefined; last_name?: string | undefined } | undefined,
  ) {
    const name = (value?: string) =>
      value ? Array.from(value.replace(/\p{Cc}/gu, ' ').trim()).slice(0, 128).join('') || null : null;
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      'customer-link:TELEGRAM_BOT:' + ownerId,
    ]);
    await db.query(
      `INSERT INTO customers(telegram_user_id,telegram_username,telegram_first_name,telegram_last_name,telegram_profile_updated_at)
       VALUES($1,$2,$3,$4,CASE WHEN $5::boolean THEN clock_timestamp() END)
       ON CONFLICT(telegram_user_id) WHERE telegram_user_id IS NOT NULL DO UPDATE SET
         telegram_username=EXCLUDED.telegram_username,telegram_first_name=EXCLUDED.telegram_first_name,
         telegram_last_name=EXCLUDED.telegram_last_name,telegram_profile_updated_at=clock_timestamp()
       WHERE $5::boolean AND (customers.telegram_profile_updated_at IS NULL OR
         ROW(customers.telegram_username,customers.telegram_first_name,customers.telegram_last_name)
         IS DISTINCT FROM ROW(EXCLUDED.telegram_username,EXCLUDED.telegram_first_name,EXCLUDED.telegram_last_name))`,
      [
        ownerId,
        profile?.username && /^[A-Za-z0-9_]{1,32}$/.test(profile.username) ? profile.username : null,
        name(profile?.first_name),
        name(profile?.last_name),
        Boolean(profile),
      ],
    );
    await db.query(
      `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at)
       SELECT id,'TELEGRAM_BOT',$1,clock_timestamp() FROM customers WHERE telegram_user_id=$1
       ON CONFLICT(provider,provider_subject) DO NOTHING`,
      [ownerId],
    );
  }
  private async poll(signal: AbortSignal) {
    let offset = 0;
    let failures = 0;
    while (!signal.aborted) {
      try {
        const updates = await this.telegram(
          'getUpdates',
          {
            offset,
            timeout: 25,
            allowed_updates: ['message', 'callback_query'],
          },
          signal,
          30_000,
        );
        if (!Array.isArray(updates)) throw new Error('TELEGRAM_UPDATES_INVALID');
        for (const raw of updates) {
          signal.throwIfAborted();
          const envelope = z.object({ update_id: z.number().int().nonnegative() }).parse(raw);
          const update = updateSchema.safeParse(raw);
          if (update.success) await this.accept(update.data);
          offset = envelope.update_id + 1;
        }
        failures = 0;
        if (!updates.length)
          await delay(this.config.API_V2_TELEGRAM_POLLING_INTERVAL_MS, undefined, { signal });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof TelegramApiError && [401, 403, 409].includes(error.status))
          throw error;
        if (++failures > 3) throw error;
        const retry = error instanceof TelegramApiError ? error.retrySeconds : 0;
        await delay(Math.max(retry, failures) * 1000, undefined, { signal }).catch(() => undefined);
      }
    }
  }

  private verifySecret(secret: string | undefined) {
    const expected = this.config.API_V2_TELEGRAM_WEBHOOK_SECRET;
    if (this.config.API_V2_TELEGRAM_UPDATE_MODE !== 'webhook' || !expected || !secret)
      throw new UnauthorizedException();
    const left = Buffer.from(expected);
    const right = Buffer.from(secret);
    if (left.length !== right.length || !timingSafeEqual(left, right))
      throw new UnauthorizedException();
  }
  private identity(update: Update) {
    const message = update.message;
    const callback = update.callback_query;
    const chat = message?.chat ?? callback?.message?.chat;
    const chatId = chat ? String(chat.id) : null;
    const ownerId = message?.from
      ? String(message.from.id)
      : callback
        ? String(callback.from.id)
        : null;
    if (
      chat?.type !== 'private' ||
      !chatId ||
      chatId !== ownerId ||
      !/^[1-9][0-9]{0,15}$/.test(ownerId)
    )
      return null;
    return { chatId, ownerId };
  }
  private async dispatch(navigation: Navigation, update: Update) {
    const { chatId, ownerId } = navigation;
    if (update.callback_query) {
      await this.callback(navigation, update.callback_query.id, update.callback_query.data);
      return;
    }
    const input = update.message?.text?.trim() ?? '';
    const { name, command, payload } = commandOf(input);
    if (name && !name.startsWith('/'))
      return this.customQuantity(navigation, input);
    if (payload && isLinkCommand(command, payload))
      return this.confirmLink(chatId, ownerId, payload.slice(5));
    if (command === '/products' || command === '/danhmuc') {
      await this.setScreen(navigation, 'CATALOG');
      return this.categories(chatId);
    }
    if (command === '/orders' || command === '/donhang') {
      await this.setScreen(navigation, 'ORDERS');
      return this.orders(chatId, ownerId);
    }
    if (command === '/cancel') {
      await this.setScreen(navigation, 'HOME');
      return this.menu(chatId, 'home');
    }
    if (command === '/start' || command === '/menu') {
      await this.setScreen(navigation, 'HOME');
      return this.menu(chatId, 'home');
    }
    if (command === '/help' || command === '/terms' || command === '/support' || command === '/paysupport') {
      await this.setScreen(navigation, command === '/support' || command === '/paysupport' ? 'SUPPORT' : 'HOME');
      return this.menu(chatId, command.slice(1) as 'help' | 'terms' | 'support' | 'paysupport');
    }
  }

  private async confirmLink(chatId: string, ownerId: string, token: string) {
    let text: string;
    try {
      await this.links.confirm(token, ownerId);
      text = 'Đã liên kết Telegram với tài khoản PhoStore của bạn.';
    } catch (error) {
      if (error instanceof BadRequestException)
        text = 'Liên kết Telegram không hợp lệ hoặc đã hết hạn. Hãy tạo mã mới trên website.';
      else if (error instanceof ConflictException)
        text = 'Hai hồ sơ có dữ liệu hoặc danh tính riêng. Vui lòng liên hệ hỗ trợ để xem xét liên kết.';
      else
        text = 'Hệ thống tạm thời không thể xác nhận liên kết Telegram. Vui lòng thử lại sau.';
    }
    return this.telegram('sendMessage', { chat_id: chatId, text });
  }
  private async isCurrentUpdate(db: ReadExecutor, { chatId, ownerId, updateId }: Navigation) {
    const row = (await db.query(
      `SELECT 1 FROM api_v2_telegram_updates WHERE chat_id=$1 AND owner_telegram_id=$2 AND update_id=$3
       FOR UPDATE`,
      [chatId, ownerId, updateId],
    )).rows[0];
    return Boolean(row);
  }

  private setScreen(navigation: Navigation, screen: 'HOME' | 'CATALOG' | 'ORDERS' | 'SUPPORT') {
    const { chatId, ownerId } = navigation;
    return this.writer.transaction(async (db) => {
      if (!await this.isCurrentUpdate(db, navigation)) return;
      await db.query(
        `UPDATE api_v2_telegram_sessions SET screen_kind=$3,active=true,updated_at=now(),
           quantity_product_id=NULL,quantity_expires_at=NULL
         WHERE chat_id=$1 AND owner_telegram_id=$2`,
        [chatId, ownerId, screen],
      );
      await db.query(
        `UPDATE api_v2_telegram_checkout_quotes SET expires_at=clock_timestamp()
         WHERE chat_id=$1 AND owner_telegram_id=$2 AND expires_at>clock_timestamp()`,
        [chatId, ownerId],
      );
    });
  }
  private async menu(chatId: string, page: 'home' | 'help' | 'terms' | 'support' | 'paysupport') {
    const values = await this.reader.read(async (db) => {
      const row = (await db.query<{ value: unknown }>(
        "SELECT value->'values' AS value FROM settings WHERE key='bot_content_v1'",
      )).rows[0];
      return Object.fromEntries(Object.entries(row?.value ?? {}).filter(([, value]) => typeof value === 'string'));
    });
    const copy = (key: string, vars?: Record<string, string>) => {
      try {
        return renderBotText(values, key, vars);
      } catch {
        return renderBotText({}, key, vars);
      }
    };
    const message = {
      home: () => copy('welcome.title', { storeName: copy('store.name') }) + '\n\n' + copy('welcome.body'),
      help: () => copy('help.body'),
      terms: () => 'Điều khoản cửa hàng\n\n' + copy('terms.body'),
      support: () => copy('support.title') + '\n\n' + copy('support.instructions'),
      paysupport: () => copy('support.paymentTitle') + '\n\n' + copy('support.instructions'),
    }[page]();
    const buttons = page === 'home' ? [
      [{ text: copy('menu.productsLabel'), callback_data: 'products' }, { text: copy('menu.ordersLabel'), callback_data: 'orders' }],
      [{ text: copy('menu.supportLabel'), callback_data: 'support' }, { text: copy('menu.helpLabel'), callback_data: 'help' }],
      [{ text: 'Điều khoản', callback_data: 'terms' }],
    ] : [[{ text: copy('menu.homeLabel'), callback_data: 'home' }]];
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: message,
      reply_markup: { inline_keyboard: buttons },
    });
  }

  private async categories(chatId: string, page = 1) {
    const categories = await this.catalog.categories();
    if (!categories.length) return this.products(chatId, 1);
    const pageSize = 12;
    const offset = (page - 1) * pageSize;
    const navigation = [
      ...(page > 1 ? [{ text: 'Trang trước', callback_data: `cats:${page - 1}` }] : []),
      ...(offset + pageSize < categories.length && page < 1000
        ? [{ text: 'Trang sau', callback_data: `cats:${page + 1}` }] : []),
    ];
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: `Danh mục sản phẩm · Trang ${page}`,
      reply_markup: { inline_keyboard: [
        ...categories.slice(offset, offset + pageSize).map((item) => [
          { text: `${item.name.slice(0, 42)} · ${item.productCount}`, callback_data: `list:${item.id}:1` },
        ]),
        ...(navigation.length ? [navigation] : []),
        [{ text: 'Tất cả sản phẩm', callback_data: 'list:all:1' }, { text: 'Menu chính', callback_data: 'home' }],
      ] },
    });
  }

  private async products(chatId: string, page: number, category?: string) {
    const { items, hasNext } = await this.catalog.products({ limit: 8, page, category });
    const cursor = category ?? 'all';
    const navigation = [
      ...(page > 1 ? [{ text: 'Trang trước', callback_data: `list:${cursor}:${page - 1}` }] : []),
      ...(hasNext && page < 1251 ? [{ text: 'Trang sau', callback_data: `list:${cursor}:${page + 1}` }] : []),
    ];
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: items.length ? `Sản phẩm · Trang ${page}` : renderBotText({}, 'catalog.empty'),
      reply_markup: {
        inline_keyboard: [
          ...items.map((row) => [{
            text: `${row.title.slice(0, 40)} · ${row.priceVnd.toLocaleString('vi-VN')}đ`,
            callback_data: `product:${row.id}`,
          }]),
          ...(navigation.length ? [navigation] : []),
          [{ text: 'Danh mục', callback_data: 'products' }, { text: 'Menu chính', callback_data: 'home' }],
        ],
      },
    });
  }
  private async orders(chatId: string, ownerId: string, page = 1) {
    const data = await this.reader.read(async (db) => {
      return (await db.query<{
        id: string;
        public_code: string;
        product_title_snapshot: string | null;
        payment_state: string;
        fulfillment_state: string;
        source: 'ORDER' | 'PAYMENT';
      }>(
        `WITH identity AS (
           SELECT i.customer_id FROM customer_identities i
           JOIN customers c ON c.id=i.customer_id AND c.telegram_user_id=$1
           WHERE i.provider='TELEGRAM_BOT' AND i.provider_subject=$1 AND i.verified_at IS NOT NULL
         )
         SELECT * FROM (
           SELECT o.id,o.public_code,o.product_title_snapshot,o.payment_state,o.fulfillment_state,
                  o.created_at,'ORDER' AS source
           FROM orders o JOIN identity i ON o.customer_id=i.customer_id
           WHERE o.owner_telegram_snapshot=$1
           ${this.config.API_V2_PAYMENT_ENABLED ? `
           UNION ALL
           SELECT p.id,'V2-'||p.order_code,c.product_title_snapshot,p.status,'NOT_READY',p.created_at,'PAYMENT'
           FROM api_v2_payments p JOIN api_v2_checkout_intents c ON c.id=p.checkout_intent_id AND c.customer_id=p.customer_id
           JOIN identity i ON p.customer_id=i.customer_id WHERE c.owner_telegram_snapshot=$1` : ''}
         ) history ORDER BY created_at DESC,id DESC LIMIT 6 OFFSET $2`,
        [ownerId, 5 * (page - 1)],
      )).rows;
    });
    const items = data.slice(0, 5);
    const navigation = [
      ...(page > 1 ? [{ text: 'Trang trước', callback_data: `orders:${page - 1}` }] : []),
      ...(data.length > 5 && page < 1000 ? [{ text: 'Trang sau', callback_data: `orders:${page + 1}` }] : []),
    ];
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: items.length ? items
        .map(
          (row) =>
            `${row.public_code} · ${row.product_title_snapshot?.slice(0, 120) ?? 'Sản phẩm'} · ${row.payment_state}/${row.fulfillment_state}`,
        )
        .join('\n') : page === 1 ? renderBotText({}, 'orders.empty') : 'Trang này không có đơn hàng.',
      reply_markup: {
        inline_keyboard: [
          ...items.map((row) => [
            { text: `Mở ${row.public_code}`, callback_data: `${row.source === 'PAYMENT' ? 'paycheck' : 'order'}:${row.id}` },
          ]),
          ...(navigation.length ? [navigation] : []),
          [{ text: 'Menu chính', callback_data: 'home' }],
        ],
      },
    });
  }
  private async callback(
    navigation: Navigation,
    callbackId: string,
    data: string | undefined,
  ) {
    const { chatId, ownerId } = navigation;
    await this.telegram('answerCallbackQuery', { callback_query_id: callbackId }).catch(() => undefined);
    if (!data) return;
    if (Buffer.byteLength(data) > 64 || (!nativeCallback.test(data) && !historicalOrderAction.test(data))) return;
    if (data === 'notice:support') {
      await this.setScreen(navigation, 'SUPPORT');
      return this.menu(chatId, 'support');
    }
    if (data === 'home' || data === 'help' || data === 'terms' || data === 'support' || data === 'paysupport') {
      await this.setScreen(navigation, data === 'support' || data === 'paysupport' ? 'SUPPORT' : 'HOME');
      return this.menu(chatId, data);
    }
    const historical = historicalOrderAction.exec(data);
    if (historical)
      return this.historicalOrderCallback(chatId, ownerId, historical[2]!, historical[1] === 'refundrequest');
    const [kind, id, argument, ...extra] = data.split(':');
    if (extra.length) return;
    const target = z.string().uuid().safeParse(id);
    if (kind === 'cats' && (id === undefined || Number(id) <= 1000)) {
      await this.setScreen(navigation, 'CATALOG');
      return this.categories(chatId, id === undefined ? 1 : Number(id));
    }
    if (kind === 'list' && (id === 'all' || target.success) && argument) {
      await this.setScreen(navigation, 'CATALOG');
      const page = Number(argument);
      if (page <= 1251) return this.products(chatId, page, id === 'all' ? undefined : target.data);
      return;
    }
    if (kind === 'orders' && (id === undefined || Number(id) <= 1000)) {
      await this.setScreen(navigation, 'ORDERS');
      return this.orders(chatId, ownerId, id === undefined ? 1 : Number(id));
    }
    if (kind === 'product' && target.success && argument === undefined) {
      await this.setScreen(navigation, 'CATALOG');
      const product = await this.catalog.detail(target.data).catch(() => null);
      if (!product)
        return this.telegram('sendMessage', {
          chat_id: chatId,
          text: 'Sản phẩm không còn sẵn sàng.',
        });
      return this.telegram('sendMessage', {
        chat_id: chatId,
        text: `${product.title}\n${product.description?.slice(0, 2200) ?? ''}\nGiá: ${product.priceVnd.toLocaleString('vi-VN')}đ`,
        reply_markup: {
          inline_keyboard: [
            ...(this.config.API_V2_CHECKOUT_ENABLED && this.config.API_V2_PAYMENT_ENABLED &&
                product.availability === 'AVAILABLE' && (product.stockQuantity ?? 0) > 0
              ? [
                  [1, 2, 3, 4, 5].filter((quantity) => quantity <= product.stockQuantity!).map((quantity) => ({
                    text: String(quantity),
                    callback_data: `checkout:${target.data}:${quantity}`,
                  })),
                  [{ text: 'Nhập số lượng', callback_data: 'quantity:' + target.data }],
                ]
              : []),
            [{ text: 'Danh mục', callback_data: 'products' }],
          ],
        },
      });
    }
    if (target.success && kind === 'checkout' && /^(?:[1-9][0-9]?|100)$/.test(argument ?? '')) {
      await this.setScreen(navigation, 'CATALOG');
      return this.previewCheckout(navigation, target.data, Number(argument));
    }
    if (target.success && argument === undefined) {
      if (kind === 'quantity') return this.beginCustomQuantity(navigation, target.data);
      if (kind === 'confirm') return this.confirmCheckout(navigation, target.data);
      if (kind === 'paycheck' || kind === 'payqr' || kind === 'paycancel' || kind === 'paycancelconfirm')
        return this.paymentAction(chatId, ownerId, target.data, kind);
      if (kind === 'refundrequest' && this.config.API_V2_CUSTOMER_REFUNDS_ENABLED) {
        const refund = await this.refunds.request(target.data, {
          provider: 'TELEGRAM_BOT', subject: ownerId,
        }).catch(() => null);
        return this.telegram('sendMessage', {
          chat_id: chatId,
          text: refund
            ? `Đơn ${refund.publicCode}\nYêu cầu hoàn tiền: ${refund.refundStatus}`
            : 'Chưa thể gửi yêu cầu hoàn tiền cho đơn hàng này.',
        });
      }
      if (kind === 'delivery' && this.config.API_V2_FULFILLMENT_ENABLED) {
        const actor = { provider: 'TELEGRAM_BOT', subject: ownerId } as const;
        const status = await this.fulfillment.deliveryStatus(target.data, actor, 'PAYMENT').catch(() => null);
        if (!status) return this.telegram('sendMessage', { chat_id: chatId, text: 'Chưa có thông tin giao hàng.' });
        return this.telegram('sendMessage', {
          chat_id: chatId,
          text: `Giao hàng: ${status.telegramDeliveryState ?? status.state}\nQuyền truy cập: ${status.access}`,
        });
      }
    }
    if (kind === 'order' && target.success && argument === undefined) {
      return this.historicalOrderCallback(chatId, ownerId, target.data, false);
    }
    if (data === 'products') {
      await this.setScreen(navigation, 'CATALOG');
      return this.categories(chatId);
    }
  }

  private async historicalOrderCallback(chatId: string, ownerId: string, reference: string, requestRefund: boolean) {
    const order = await this.reader.read(async (db) =>
      (await db.query<{
        id: string;
        public_code: string;
        product_title_snapshot: string | null;
        payment_state: string;
        fulfillment_state: string;
        refund_state: string;
      }>(
        `SELECT o.id,o.public_code,o.product_title_snapshot,o.payment_state,o.fulfillment_state,o.refund_state
         FROM orders o JOIN customer_identities i ON i.customer_id=o.customer_id
         JOIN customers c ON c.id=o.customer_id
         WHERE ${reference.startsWith('SS') ? 'o.public_code' : 'o.id'}=$1
           AND o.owner_telegram_snapshot=$2 AND c.telegram_user_id=$2 AND i.provider='TELEGRAM_BOT'
           AND i.provider_subject=$2 AND i.verified_at IS NOT NULL`,
        [reference, ownerId],
      )).rows[0],
    );
    if (!order)
      return this.telegram('sendMessage', { chat_id: chatId, text: 'Không tìm thấy đơn hàng.' });
    if (requestRefund) {
      const refund = this.config.API_V2_CUSTOMER_REFUNDS_ENABLED
        ? await this.refunds.request(order.id, { provider: 'TELEGRAM_BOT', subject: ownerId }).catch(() => null)
        : null;
      return this.telegram('sendMessage', {
        chat_id: chatId,
        text: refund
          ? `Đơn ${refund.publicCode}\nYêu cầu hoàn tiền: ${refund.refundStatus}`
          : 'Chưa thể gửi yêu cầu hoàn tiền cho đơn hàng này.',
      });
    }
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: `${order.public_code}\n${order.product_title_snapshot?.slice(0, 120) ?? 'Sản phẩm'}\nThanh toán: ${order.payment_state}\nGiao hàng: ${order.fulfillment_state}`,
      ...(this.config.API_V2_CUSTOMER_REFUNDS_ENABLED && order.payment_state === 'PAID' &&
           order.fulfillment_state !== 'DELIVERED' && order.refund_state === 'NONE'
        ? { reply_markup: { inline_keyboard: [[{
            text: 'Yêu cầu hoàn tiền', callback_data: 'refundrequest:' + order.id,
          }]] } }
        : {}),
    });
  }

  private async beginCustomQuantity(navigation: Navigation, productId: string) {
    const { chatId, ownerId } = navigation;
    if (!this.config.API_V2_CHECKOUT_ENABLED || !this.config.API_V2_PAYMENT_ENABLED) return;
    const product = await this.catalog.detail(productId).catch(() => null);
    const limit = Math.min(100, product?.stockQuantity ?? 0);
    if (product?.availability !== 'AVAILABLE' || limit < 1) return this.checkoutUnavailable(chatId);
    await this.setScreen(navigation, 'CATALOG');
    const saved = await this.writer.transaction(async (db) => {
      if (!await this.isCurrentUpdate(db, navigation)) return false;
      const row = await db.query(
        `UPDATE api_v2_telegram_sessions SET quantity_product_id=$3,
           quantity_expires_at=clock_timestamp()+interval '5 minutes'
         WHERE chat_id=$1 AND owner_telegram_id=$2 AND screen_kind='CATALOG' RETURNING chat_id`,
        [chatId, ownerId, productId],
      );
      return row.rows.length > 0;
    });
    if (!saved) return;
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: `Nhập số lượng từ 1 đến ${limit}.`,
      reply_markup: { inline_keyboard: [[{ text: 'Chọn lại', callback_data: 'product:' + productId }]] },
    });
  }

  private async customQuantity(navigation: Navigation, input: string) {
    const { chatId, ownerId } = navigation;
    if (!this.config.API_V2_CHECKOUT_ENABLED || !this.config.API_V2_PAYMENT_ENABLED) return;
    const draft = await this.writer.transaction(async (db) => {
      if (!await this.isCurrentUpdate(db, navigation)) return null;
      const row = (await db.query<{ quantity_product_id: string; expired: boolean }>(
        `SELECT quantity_product_id,quantity_expires_at<=clock_timestamp() AS expired
         FROM api_v2_telegram_sessions WHERE chat_id=$1 AND owner_telegram_id=$2
           AND quantity_product_id IS NOT NULL FOR UPDATE`,
        [chatId, ownerId],
      )).rows[0];
      if (!row) return null;
      const quantity = /^(?:[1-9][0-9]?|100)$/.test(input) ? Number(input) : null;
      if (row.expired || quantity !== null)
        await db.query(
          `UPDATE api_v2_telegram_sessions SET quantity_product_id=NULL,quantity_expires_at=NULL
           WHERE chat_id=$1 AND owner_telegram_id=$2`,
          [chatId, ownerId],
        );
      return { productId: row.quantity_product_id, expired: row.expired, quantity };
    });
    if (!draft) return;
    if (draft.expired) return this.telegram('sendMessage', { chat_id: chatId, text: renderBotText({}, 'errors.draftExpired') });
    if (draft.quantity === null)
      return this.telegram('sendMessage', { chat_id: chatId, text: 'Vui lòng nhập một số nguyên từ 1 đến 100.' });
    const product = await this.catalog.detail(draft.productId).catch(() => null);
    const stock = product?.stockQuantity;
    if (
      !product ||
      product.availability !== 'AVAILABLE' ||
      typeof stock !== 'number' ||
      !Number.isSafeInteger(stock) ||
      stock < draft.quantity
    )
      return this.telegram('sendMessage', {
        chat_id: chatId,
        text: 'Số lượng vừa chọn vượt tồn kho hoặc sản phẩm không còn sẵn sàng. Vui lòng chọn lại.',
      });
    return this.previewCheckout(navigation, draft.productId, draft.quantity);
  }

  private async previewCheckout(navigation: Navigation, productId: string, quantity: number) {
    const { chatId, ownerId } = navigation;
    if (!this.config.API_V2_CHECKOUT_ENABLED || !this.config.API_V2_PAYMENT_ENABLED) return;
    const actor = { provider: 'TELEGRAM_BOT', subject: ownerId } as const;
    let quote: Awaited<ReturnType<CheckoutQuoteService['quote']>> | null = null;
    try {
      quote = await this.quotes.quote({ productId, quantity }, actor);
    } catch (error) {
      return this.checkoutUnavailable(chatId, this.checkoutFailureMessage(error));
    }
    if (!quote) return this.checkoutUnavailable(chatId);
    const quoteId = randomUUID();
    const saved = await this.writer.transaction(async (db) => {
      if (!await this.isCurrentUpdate(db, navigation)) return false;
      await db.query(
        `INSERT INTO api_v2_telegram_checkout_quotes(chat_id,owner_telegram_id,quote_id,quote_token,expires_at)
         VALUES($1,$2,$3,$4,$5) ON CONFLICT(chat_id,owner_telegram_id) DO UPDATE
         SET quote_id=EXCLUDED.quote_id,quote_token=EXCLUDED.quote_token,expires_at=EXCLUDED.expires_at`,
        [chatId, ownerId, quoteId, quote.quoteToken, quote.expiresAt],
      );
      return true;
    });
    if (!saved) return;
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: `${quote.product.title}\nSố lượng: ${quantity}\nTổng tiền: ${quote.totalVnd.toLocaleString('vi-VN')}đ`,
      reply_markup: { inline_keyboard: [
        [{ text: 'Xác nhận', callback_data: 'confirm:' + quoteId }],
        [{ text: 'Chọn lại', callback_data: 'product:' + productId }],
      ] },
    });
  }

  private async confirmCheckout(navigation: Navigation, quoteId: string) {
    const { chatId, ownerId } = navigation;
    if (!this.config.API_V2_CHECKOUT_ENABLED || !this.config.API_V2_PAYMENT_ENABLED) return;
    const draft = await this.writer.transaction(async (db) => {
      if (!await this.isCurrentUpdate(db, navigation)) return undefined;
      return (await db.query<{ quote_token: string }>(
        `SELECT quote_token FROM api_v2_telegram_checkout_quotes
         WHERE chat_id=$1 AND owner_telegram_id=$2 AND quote_id=$3 AND expires_at>clock_timestamp()`,
        [chatId, ownerId, quoteId],
      )).rows[0];
    });
    if (!draft)
      return this.checkoutUnavailable(
        chatId,
        'Phiên mua hàng đã hết hạn. Vui lòng chọn lại sản phẩm.',
      );
    const actor = { provider: 'TELEGRAM_BOT', subject: ownerId } as const;
    let payment: Awaited<ReturnType<PaymentV2Service['detail']>> | null = null;
    try {
      const intent = await this.checkout.create(
        { quoteToken: draft.quote_token, idempotencyKey: quoteId },
        actor,
      );
      payment = await this.payments.reserve(intent.id, {}, actor);
    } catch (error) {
      return this.checkoutUnavailable(chatId, this.checkoutFailureMessage(error));
    }
    if (!payment) return this.checkoutUnavailable(chatId);
    return this.showPayment(chatId, ownerId, payment);
  }

  private async paymentAction(
    chatId: string, ownerId: string, id: string, action: 'paycheck' | 'payqr' | 'paycancel' | 'paycancelconfirm',
  ) {
    if (!this.config.API_V2_PAYMENT_ENABLED) return;
    const actor = { provider: 'TELEGRAM_BOT', subject: ownerId } as const;
    let payment: Awaited<ReturnType<PaymentV2Service['detail']>> | null = null;
    try {
      payment = await (action === 'paycancelconfirm'
        ? this.payments.cancel(id, {}, actor)
        : this.payments.detail(id, actor, 'CUSTOMER'));
    } catch (error) {
      return this.checkoutUnavailable(chatId, this.paymentFailureMessage(error));
    }
    if (!payment) return this.checkoutUnavailable(chatId);
    if (action === 'payqr') {
      if (payment.paymentInstructionsAvailable && 'qrPayload' in payment && typeof payment.qrPayload === 'string')
        return this.sendPaymentQr(chatId, payment.qrPayload, payment.amountVnd, payment.expiresAt);
      return this.showPayment(chatId, ownerId, payment);
    }
    if (action === 'paycancel' && payment.cancelAvailable) {
      return this.telegram('sendMessage', {
        chat_id: chatId,
        text: 'Bạn có muốn yêu cầu hủy thanh toán này?',
        reply_markup: { inline_keyboard: [
          [{ text: 'Xác nhận hủy', callback_data: 'paycancelconfirm:' + id }],
          [{ text: 'Giữ thanh toán', callback_data: 'paycheck:' + id }],
        ] },
      });
    }
    return this.showPayment(chatId, ownerId, payment);
  }

  private async showPayment(
    chatId: string,
    ownerId: string,
    payment: Awaited<ReturnType<PaymentV2Service['detail']>>,
  ) {
    const keyboard: Array<Array<{ text: string; callback_data?: string; url?: string }>> = [
      [{ text: 'Kiểm tra thanh toán', callback_data: 'paycheck:' + payment.id }],
    ];
    const checkoutUrl =
      'checkoutUrl' in payment && typeof payment.checkoutUrl === 'string'
        ? payment.checkoutUrl
        : undefined;
    if (payment.paymentInstructionsAvailable && checkoutUrl && /^https:\/\//i.test(checkoutUrl))
      keyboard.push([{ text: 'Mở trang thanh toán', url: checkoutUrl }]);
    if (payment.paymentInstructionsAvailable)
      keyboard.push([{ text: 'Mở mã QR', callback_data: 'payqr:' + payment.id }]);
    if (payment.cancelAvailable) keyboard.push([{ text: 'Hủy thanh toán', callback_data: 'paycancel:' + payment.id }]);
    if (payment.status === 'PAID' && this.config.API_V2_FULFILLMENT_ENABLED)
      keyboard.push([{ text: 'Kiểm tra giao hàng', callback_data: 'delivery:' + payment.id }]);
    const refund = payment.status === 'PAID' && this.config.API_V2_CUSTOMER_REFUNDS_ENABLED
      ? await this.reader.read(async (db) => (await db.query<{ status: string | null; eligible: boolean }>(
          `SELECT r.status,NOT p.needs_review AND NOT EXISTS(
             SELECT 1 FROM api_v2_supplier_purchases s WHERE s.payment_id=p.id AND s.state='CONFIRMED'
           ) AS eligible
           FROM api_v2_payments p JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id
           JOIN customer_identities i ON i.customer_id=p.customer_id
           LEFT JOIN api_v2_refund_requests r ON r.payment_id=p.id
           WHERE p.id=$1 AND p.status='PAID' AND q.owner_telegram_snapshot=$2 AND i.verified_at IS NOT NULL
             AND i.provider='TELEGRAM_BOT' AND i.provider_subject=$2
             AND EXISTS(SELECT 1 FROM customers c WHERE c.id=p.customer_id AND c.telegram_user_id=$2)`,
          [payment.id, ownerId],
        )).rows[0])
      : undefined;
    if (refund?.eligible && refund.status === null)
      keyboard.push([{ text: 'Yêu cầu hoàn tiền', callback_data: 'refundrequest:' + payment.id }]);
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: `Tổng tiền: ${(payment.amountVnd ?? 0).toLocaleString('vi-VN')}đ\nThanh toán: ${payment.status}\nYêu cầu hủy: ${payment.cancellationState}` +
        (refund?.status ? `\nYêu cầu hoàn tiền: ${refund.status}` : ''),
      reply_markup: { inline_keyboard: keyboard },
    });
  }

  private async sendPaymentQr(chatId: string, payload: string, amount: number | null, expiresAt: string | null) {
    if (!payload || Buffer.byteLength(payload) > 2048 || /TEST_ONLY|MOCK_NOT_A_PAYMENT/i.test(payload) ||
        amount === null || expiresAt === null || Date.parse(expiresAt) <= Date.now())
      return this.checkoutUnavailable(chatId);
    const image = await QRCode.toBuffer(payload, { type: 'png', width: 384, margin: 2, errorCorrectionLevel: 'M' });
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set('protect_content', 'true');
    form.set('caption', `Tổng tiền: ${amount.toLocaleString('vi-VN')}đ\nHết hạn: ${new Date(expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`);
    form.set('photo', new Blob([Uint8Array.from(image)], { type: 'image/png' }), 'payos.png');
    return this.telegram('sendPhoto', form);
  }

  private checkoutUnavailable(chatId: string, message = 'Chưa thể thực hiện yêu cầu. Hãy kiểm tra liên kết tài khoản hoặc chọn lại sản phẩm.') {
    return this.telegram('sendMessage', {
      chat_id: chatId,
      text: message,
    });
  }
  private checkoutFailureMessage(error: unknown) {
    if (
      error instanceof CheckoutError &&
      ['QUOTE_STALE', 'PRODUCT_UNAVAILABLE', 'DISCOUNT_NOT_APPLICABLE'].includes(error.safeCode)
    )
      return 'Giá, tồn kho hoặc điều kiện sản phẩm đã thay đổi. Vui lòng chọn lại sản phẩm.';
    if (error instanceof CheckoutError && error.safeCode === 'QUOTE_EXPIRED')
      return 'Phiên mua hàng đã hết hạn. Vui lòng chọn lại sản phẩm.';
    if (error instanceof CheckoutError && error.safeCode === 'CHECKOUT_RETRY_REQUIRED')
      return 'Thanh toán chưa xác định kết quả. Hãy mở Đơn hàng để kiểm tra trước khi thử lại.';
    return undefined;
  }
  private paymentFailureMessage(error: unknown) {
    if (error instanceof PaymentV2Error && error.safeCode === 'PAYMENT_REVIEW_REQUIRED')
      return 'Thanh toán này cần được đối soát. Vui lòng mở Đơn hàng hoặc liên hệ hỗ trợ, không tạo QR mới.';
    if (error instanceof PaymentV2Error && error.safeCode === 'PAYMENT_RETRY_REQUIRED')
      return 'Chưa xác định được kết quả thanh toán. Vui lòng mở Đơn hàng để kiểm tra trước khi thử lại.';
    if (error instanceof PaymentV2Error && error.safeCode === 'PAYMENT_DISABLED')
      return 'Thanh toán tạm thời chưa sẵn sàng. Vui lòng thử lại sau.';
    return undefined;
  }
  private async telegram(method: string, body: unknown, signal?: AbortSignal, timeoutMs = 2000) {
    if (!this.config.API_V2_TELEGRAM_BOT_TOKEN) return;
    const timeout = AbortSignal.timeout(timeoutMs);
    const response = await fetch(
      `https://api.telegram.org/bot${this.config.API_V2_TELEGRAM_BOT_TOKEN}/${method}`,
      {
        method: 'POST',
        redirect: 'error',
        ...(body instanceof FormData
          ? { body }
          : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      },
    ).catch(() => {
      throw new TelegramApiError(0, 0);
    });
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      result?: unknown;
      parameters?: { retry_after?: number };
    } | null;
    if (response.ok && data?.ok === true) return data.result;
    const retry = data?.parameters?.retry_after;
    throw new TelegramApiError(
      response.status,
      Number.isSafeInteger(retry) ? Math.min(300, Math.max(0, retry!)) : 0,
    );
  }
}
