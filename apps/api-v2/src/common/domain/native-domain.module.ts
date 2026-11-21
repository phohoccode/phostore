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
import { CustomerRepository, type CustomerRepositoryOptions } from '@sumistore/customer';
import type { Pool } from 'pg';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';
import { NATIVE_DOMAIN_RUNTIME } from './native-domain.tokens.js';

export type NativeDomainRuntime = {
  catalog: ReturnType<typeof createCatalogRuntime> | null;
  payments: ReturnType<typeof createPaymentRuntime>['engine'] | null;
  customer: CustomerRepository | null;
  pool: Pool | null;
};

@Injectable()
export class NativeDomainRuntimeService implements OnModuleDestroy {
  readonly runtime: NativeDomainRuntime;
  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.DATABASE_URL) {
      this.runtime = { catalog: null, payments: null, customer: null, pool: null };
      return;
    }
    let env: ReturnType<typeof parseEnv>;
    try {
      env = parseEnv(process.env);
    } catch {
      this.runtime = { catalog: null, payments: null, customer: null, pool: null };
      return;
    }
    try {
      const catalog = createCatalogRuntime(process.env, { durable: true });
      const customerOptions: CustomerRepositoryOptions = {
        callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
        pageSize: 20,
        quantityMax: 100,
        maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
        minMarginBps: env.MIN_GROSS_MARGIN_BPS,
        costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
      };
      const customer =
        customerOptions.callbackSecret.length >= 32
          ? new CustomerRepository(catalog.pool, customerOptions)
          : null;
      const payments = createPaymentRuntime(catalog.pool, env, {
        channel: 'WEBSITE',
        customer: customerOptions,
      }).engine;
      this.runtime = { catalog, payments, customer, pool: catalog.pool };
    } catch {
      this.runtime = { catalog: null, payments: null, customer: null, pool: null };
    }
  }
  async onModuleDestroy() {
    await this.runtime.catalog?.close();
  }
}

@Global()
@Module({})
export class NativeDomainModule {
  static register(): DynamicModule {
    return {
      module: NativeDomainModule,
      providers: [
        NativeDomainRuntimeService,
        {
          provide: NATIVE_DOMAIN_RUNTIME,
          useFactory: (service: NativeDomainRuntimeService) => service.runtime,
          inject: [NativeDomainRuntimeService],
        },
      ],
      exports: [NATIVE_DOMAIN_RUNTIME, NativeDomainRuntimeService],
    };
  }
}
