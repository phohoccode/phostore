import { Global, Module, type DynamicModule } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from './config/config.js';
import { DatabaseService } from './database/database.service.js';
import { AdminWriteDatabaseService } from './database/admin-write-database.service.js';
import { CheckoutWriteDatabaseService } from './database/checkout-write-database.service.js';
import { PaymentWriteDatabaseService } from './database/payment-write-database.service.js';
import { FulfillmentWriteDatabaseService } from './database/fulfillment-write-database.service.js';
import { WorkerWriteDatabaseService } from './database/worker-write-database.service.js';
import { TelegramWriteDatabaseService } from './database/telegram-write-database.service.js';

@Global()
@Module({})
export class RuntimeModule {
  static register(config: ApiV2Config): DynamicModule {
    return {
      module: RuntimeModule,
      providers: [
        { provide: API_V2_CONFIG, useValue: config },
        DatabaseService,
        AdminWriteDatabaseService,
        CheckoutWriteDatabaseService,
        PaymentWriteDatabaseService,
        FulfillmentWriteDatabaseService,
        WorkerWriteDatabaseService,
        TelegramWriteDatabaseService,
      ],
      exports: [
        API_V2_CONFIG,
        DatabaseService,
        AdminWriteDatabaseService,
        CheckoutWriteDatabaseService,
        PaymentWriteDatabaseService,
        FulfillmentWriteDatabaseService,
        WorkerWriteDatabaseService,
        TelegramWriteDatabaseService,
      ],
    };
  }
}
