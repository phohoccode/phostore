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
import { LegacyParityModule } from './modules/legacy-parity/legacy-parity.module.js';
import { LegacyRuntimeModule } from './modules/legacy-compat/legacy-runtime.module.js';
import { NativeDomainModule } from './common/domain/native-domain.module.js';

@Module({})
export class AppModule {
  static register(config: ApiV2Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        RuntimeModule.register(config),
        NativeDomainModule.register(),
        HealthModule,
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [CatalogReadModule]),
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [SupplierReadModule]),
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [AdminCatalogModule]),
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [AdminSettingsModule]),
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [AdminPromotionsModule]),
        AdminSessionModule,
        AdminAuditModule,
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [OrderReadModule]),
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [CheckoutModule]),
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [PaymentsModule]),
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [FulfillmentModule]),
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [RefundsModule]),
        WorkerModule,
        ...(config.API_V2_LEGACY_LOGIC_ENABLED ? [] : [LegacyParityModule]),
        LegacyRuntimeModule.register(),
      ],
    };
  }
}
