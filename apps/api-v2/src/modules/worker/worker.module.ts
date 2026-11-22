import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { OperationalWorkerService } from './operational-worker.service.js';
import { WorkerController } from './worker.controller.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { FulfillmentModule } from '../fulfillment/fulfillment.module.js';
import { CatalogSchedulerService } from './catalog-scheduler.service.js';
import { CatalogSyncModule } from '../catalog/catalog-sync.module.js';
import { RecoveryNotificationService } from './recovery-notification.service.js';
import { TelegramDeliveryService } from '../fulfillment/telegram-delivery.service.js';
import { HistoricalRecoveryService } from './historical-recovery.service.js';

@Module({
  imports: [AdminAuthModule, PaymentsModule, FulfillmentModule, CatalogSyncModule],
  providers: [
    OperationalWorkerService, CatalogSchedulerService, RecoveryNotificationService,
    TelegramDeliveryService, HistoricalRecoveryService,
  ],
  controllers: [WorkerController],
})
export class WorkerModule {}
