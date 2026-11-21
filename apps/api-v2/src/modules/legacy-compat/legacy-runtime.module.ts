import {
  Global,
  Inject,
  Injectable,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
} from '@nestjs/common';
import { parseEnv } from '@sumistore/config';
import { createCatalogRuntime } from '@sumistore/catalog';
import { createPaymentRuntime } from '@sumistore/payments';
import { DiscountService } from '@sumistore/payments';
import {
  CustomerRepository,
  CustomerOrderAccess,
  BotContentStore,
  type CustomerRepositoryOptions,
} from '@sumistore/customer';
import type { Pool } from 'pg';
import {
  FulfillmentEngine,
  FulfillmentReadRepository,
  RecoveryNotificationConsumer,
  TelegramPrivateTransport,
} from '@sumistore/fulfillment';
import {
  SupplierRegistry,
  SumistoreSupplierAdapter,
  createCanbosoSupplierAdapter,
  createVuaviaSupplierAdapter,
  createSupplierAdapter,
} from '@sumistore/sumistore';
import { loadFulfillmentKeyring } from '@sumistore/security';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import {
  LegacyCatalogController,
  LegacyPublicCatalogController,
  LegacyAdminEngineController,
  LegacyBotContentController,
  LegacyCustomerEngineController,
  LegacyBotCommandsController,
  LegacyCheckoutController,
} from './legacy-engine.controller.js';
import {
  LegacySupplierController,
  LegacySupplierReadController,
  LegacyWalletController,
} from './legacy-supplier.controller.js';
import { LegacyFulfillmentController } from './legacy-fulfillment.controller.js';
import { LegacyCustomerArtifactController } from './legacy-customer-artifact.controller.js';
import {
  LegacyPublicAnnouncementsController,
  LegacyAdminAnnouncementsController,
} from './announcements.controller.js';
import { LegacyOrderResolutionController } from './order-resolution.controller.js';
import {
  LegacyPaymentWebhookController,
  LegacyPaymentRedirectController,
} from './legacy-payment.controller.js';
import { LegacySupplierSpecificController } from './legacy-supplier-specific.controller.js';
import { OrderResolutionService } from './order-resolution-service.js';
import { AnnouncementService } from './announcements.js';
import { createBot, type BotRuntime } from './telegram/bot.js';
import { LegacyTelegramController } from './legacy-telegram.controller.js';
import { LegacyBotContentService } from './legacy-bot-content.service.js';
import { LegacyPaymentMaintenanceService } from './legacy-payment-maintenance.service.js';
import { createCustomerDashboard, type CustomerDashboard } from './customer-dashboard.js';
import { LegacySettingsController } from './legacy-settings.controller.js';
import {
  LegacyDiscountController,
  LegacyPublicDiscountController,
} from './legacy-discount.controller.js';
import { AdminReadRepository } from './admin-read-model.js';

import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
export { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';

export type LegacyRuntime = {
  enabled: boolean;
  env: ReturnType<typeof parseEnv> | null;
  pool: Pool | null;
  catalog: ReturnType<typeof createCatalogRuntime> | null;
  payments: ReturnType<typeof createPaymentRuntime>['engine'] | null;
  discounts: DiscountService | null;
  adminRead: AdminReadRepository | null;
  customer: CustomerRepository | null;
  botContent: BotContentStore | null;
  botContentService: LegacyBotContentService | null;
  customerIdForSubject: (subject: string) => Promise<string>;
  orderResolution: OrderResolutionService | null;
  announcements: AnnouncementService | null;
  fulfillment: FulfillmentEngine | null;
  fulfillmentRecovery: RecoveryNotificationConsumer | null;
  fulfillmentRead: FulfillmentReadRepository | null;
  orderAccess: CustomerOrderAccess | null;
  customerDashboard: CustomerDashboard | null;
  telegram: BotRuntime | null;
  telegramSecret: string | null;
};

@Injectable()
export class LegacyRuntimeService implements OnModuleDestroy {
  readonly runtime: LegacyRuntime;
  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_LEGACY_LOGIC_ENABLED || !config.API_V2_LEGACY_DATABASE_URL) {
      this.runtime = {
        enabled: false,
        env: null,
        pool: null,
        catalog: null,
        payments: null,
        discounts: null,
        adminRead: null,
        customer: null,
        botContent: null,
        botContentService: null,
        customerIdForSubject: async () => {
          throw new Error('LEGACY_RUNTIME_DISABLED');
        },
        orderResolution: null,
        announcements: null,
        fulfillment: null,
        fulfillmentRecovery: null,
        fulfillmentRead: null,
        orderAccess: null,
        customerDashboard: null,
        telegram: null,
        telegramSecret: null,
      };
      return;
    }
    const input: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: config.API_V2_LEGACY_DATABASE_URL,
    };
    const env = parseEnv(input);
    const catalog = createCatalogRuntime(input, { durable: true });
    const payments = createPaymentRuntime(catalog.pool, env, {
      channel: 'WEBSITE',
      customer: {
        callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
        maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
        minMarginBps: env.MIN_GROSS_MARGIN_BPS,
        costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
      },
    });
    let fulfillment: FulfillmentEngine | null = null;
    let fulfillmentRecovery: RecoveryNotificationConsumer | null = null;
    if (
      env.PURCHASE_RUNTIME_MODE === 'live' &&
      env.TELEGRAM_BOT_TOKEN &&
      (env.FULFILLMENT_ENCRYPTION_KEY_BASE64 || env.FULFILLMENT_KEYRING_FILE)
    ) {
      const { currentKeyVersion: keyVersion, keyring } = loadFulfillmentKeyring(env);
      const registry = new SupplierRegistry();
      try {
        registry.register(new SumistoreSupplierAdapter(createSupplierAdapter(input)));
      } catch {
        /* runtime gate below */
      }
      registry.register(
        createCanbosoSupplierAdapter({
          buyerKey: env.CANBOSO_BUYER_API_KEY,
          readOnlyEnabled: env.CANBOSO_READ_ONLY_ENABLED,
          purchaseEnabled: env.CANBOSO_PURCHASE_ENABLED,
        }),
      );
      registry.register(
        createVuaviaSupplierAdapter({ apiKey: env.VUAVIA_API_KEY, purchaseEnabled: true }),
      );
      const telegram = new TelegramPrivateTransport(env.TELEGRAM_BOT_TOKEN);
      fulfillment = new FulfillmentEngine(catalog.pool, registry, telegram, {
        enabled: true,
        mode: 'LIVE',
        fixtureTag: 'P08_LIVE',
        testOwnerIds: [],
        currentKeyVersion: keyVersion,
        keyring,
        customer: {
          callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
          maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
          minMarginBps: env.MIN_GROSS_MARGIN_BPS,
        },
        leaseSeconds: env.WORKER_LEASE_SECONDS,
      });
      fulfillmentRecovery = new RecoveryNotificationConsumer(catalog.pool, telegram, {
        leaseSeconds: Math.max(90, env.WORKER_LEASE_SECONDS),
      });
    }
    let customer: CustomerRepository | null = null;
    const customerOptions: CustomerRepositoryOptions = {
      callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
      pageSize: 20,
      quantityMax: 100,
      maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
      minMarginBps: env.MIN_GROSS_MARGIN_BPS,
      costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
    };
    if (customerOptions.callbackSecret.length >= 32)
      customer = new CustomerRepository(catalog.pool, customerOptions);
    const botContent = new BotContentStore(catalog.pool, {
      'store.name': env.STORE_DISPLAY_NAME,
      'support.instructions': env.STORE_SUPPORT_TEXT,
      ...(env.STORE_TERMS_TEXT ? { 'terms.body': env.STORE_TERMS_TEXT } : {}),
    });
    this.runtime = {
      enabled: true,
      env,
      pool: catalog.pool,
      catalog,
      payments: payments.engine,
      discounts: new DiscountService(catalog.pool),
      adminRead: new AdminReadRepository(catalog.pool, env.SUPPLIER_DATA_MAX_AGE_SECONDS),
      customer,
      botContent,
      botContentService: new LegacyBotContentService(botContent, env.TELEGRAM_BOT_TOKEN),
      customerIdForSubject: async (subject: string) => {
        const row = (
          await catalog.pool.query(
            'SELECT customer_id FROM customer_identities WHERE provider_subject=$1 AND verified_at IS NOT NULL LIMIT 1',
            [subject],
          )
        ).rows[0];
        if (!row) throw new Error('CUSTOMER_NOT_FOUND');
        return String(row.customer_id);
      },
      orderResolution: new OrderResolutionService(catalog.pool),
      announcements: new AnnouncementService(catalog.pool),
      fulfillment,
      fulfillmentRecovery,
      fulfillmentRead: new FulfillmentReadRepository(catalog.pool),
      orderAccess: env.CUSTOMER_WEB_BASE_URL
        ? new CustomerOrderAccess(
            catalog.pool,
            new URL(env.CUSTOMER_WEB_BASE_URL).origin,
            env.STORE_SUPPORT_TEXT,
          )
        : null,
      customerDashboard: createCustomerDashboard(catalog.pool, payments.engine, input),
      telegram:
        env.TELEGRAM_BOT_TOKEN &&
        customer &&
        (env.TELEGRAM_UPDATE_MODE === 'polling' || Boolean(env.TELEGRAM_WEBHOOK_URL))
          ? createBot({
              token: env.TELEGRAM_BOT_TOKEN,
              pollingEnabled: false,
              updateMode: env.TELEGRAM_UPDATE_MODE,
              ...(env.TELEGRAM_WEBHOOK_URL ? { webhookUrl: env.TELEGRAM_WEBHOOK_URL } : {}),
              testMode: env.BOT_TEST_MODE,
              testUserIds: env.BOT_TEST_USER_IDS.split(',').filter(Boolean),
              repository: customer,
              payments: payments.engine,
              content: {
                name: env.STORE_DISPLAY_NAME,
                support: env.STORE_SUPPORT_TEXT,
                terms: env.STORE_TERMS_TEXT ?? '',
              },
            })
          : null,
      telegramSecret: env.TELEGRAM_WEBHOOK_SECRET ?? null,
    };
  }
  async onModuleDestroy() {
    await this.runtime.catalog?.close();
  }
}

@Global()
@Module({})
export class LegacyRuntimeModule {
  static register(): DynamicModule {
    return {
      module: LegacyRuntimeModule,
      imports: [AdminAuthModule, CustomerAuthModule],
      providers: [
        LegacyRuntimeService,
        LegacyPaymentMaintenanceService,
        {
          provide: LEGACY_RUNTIME,
          useFactory: (runtime: LegacyRuntimeService) => runtime.runtime,
          inject: [LegacyRuntimeService],
        },
      ],
      controllers: [
        LegacyCatalogController,
        LegacyPublicCatalogController,
        LegacyAdminEngineController,
        LegacyBotContentController,
        LegacyBotCommandsController,
        LegacyCheckoutController,
        LegacySettingsController,
        LegacyDiscountController,
        LegacyPublicDiscountController,
        LegacyCustomerEngineController,
        LegacySupplierController,
        LegacySupplierReadController,
        LegacyWalletController,
        LegacyFulfillmentController,
        LegacyCustomerArtifactController,
        LegacyPublicAnnouncementsController,
        LegacyAdminAnnouncementsController,
        LegacyOrderResolutionController,
        LegacyPaymentWebhookController,
        LegacyPaymentRedirectController,
        LegacySupplierSpecificController,
        LegacyTelegramController,
      ],
      exports: [LegacyRuntimeService, LEGACY_RUNTIME],
    };
  }
}
