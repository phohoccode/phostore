import { Module, type DynamicModule } from '@nestjs/common';
import type { ApiV2Config } from './common/config/config.js';
import { RuntimeModule } from './common/runtime.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { CatalogReadModule } from './modules/catalog/catalog-read.module.js';
import { SupplierReadModule } from './modules/suppliers/supplier-read.module.js';
import { AdminCatalogModule } from './modules/admin-catalog/admin-catalog.module.js';
import { AdminSettingsModule } from './modules/admin-settings/admin-settings.module.js';
import { AdminPromotionsModule } from './modules/admin-promotions/admin-promotions.module.js';
import { AdminSessionModule } from './modules/admin-session/admin-session.module.js';
import { AdminAuditModule } from './modules/admin-audit/admin-audit.module.js';
import { OrderReadModule } from './modules/orders/order-read.module.js';
import { CheckoutModule } from './modules/checkout/checkout.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { FulfillmentModule } from './modules/fulfillment/fulfillment.module.js';
import { RefundsModule } from './modules/refunds/refunds.module.js';
import { WorkerModule } from './modules/worker/worker.module.js';
import { AdminReadModule } from './modules/admin-read/admin-read.module.js';
import { AnnouncementsModule } from './modules/announcements/announcements.module.js';
import { OrderResolutionModule } from './modules/order-resolution/order-resolution.module.js';
import { BotContentModule } from './modules/bot-content/bot-content.module.js';
import { TelegramModule } from './modules/telegram/telegram.module.js';

@Module({})
export class AppModule {
  static register(config: ApiV2Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        RuntimeModule.register(config),
        AdminReadModule,
        AnnouncementsModule,
        OrderResolutionModule,
        BotContentModule,
        TelegramModule,
        HealthModule,
        CatalogReadModule,
        SupplierReadModule,
        AdminCatalogModule,
        AdminSettingsModule,
        AdminPromotionsModule,
        AdminSessionModule,
        AdminAuditModule,
        OrderReadModule,
        CheckoutModule,
        PaymentsModule,
        FulfillmentModule,
        RefundsModule,
        WorkerModule,
      ],
    };
  }
}
