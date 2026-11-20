import { Module, type DynamicModule } from '@nestjs/common';
import type { ApiV2Config } from './common/config/config.js';
import { RuntimeModule } from './common/runtime.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { CatalogReadModule } from './modules/catalog/catalog-read.module.js';
import { SupplierReadModule } from './modules/suppliers/supplier-read.module.js';
import { AdminCatalogModule } from './modules/admin-catalog/admin-catalog.module.js';
import { AdminSettingsModule } from './modules/admin-settings/admin-settings.module.js';
import { AdminPromotionsModule } from './modules/admin-promotions/admin-promotions.module.js';
import { OrderReadModule } from './modules/orders/order-read.module.js';
import { CheckoutModule } from './modules/checkout/checkout.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { FulfillmentModule } from './modules/fulfillment/fulfillment.module.js';

@Module({})
export class AppModule {
  static register(config: ApiV2Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        RuntimeModule.register(config),
        HealthModule,
        CatalogReadModule,
        SupplierReadModule,
        AdminCatalogModule,
        AdminSettingsModule,
        AdminPromotionsModule,
        OrderReadModule,
        CheckoutModule,
        PaymentsModule,
        FulfillmentModule,
      ],
    };
  }
}
