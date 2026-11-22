import { Module } from '@nestjs/common';
import { TelegramController, TelegramLinkController } from './telegram.controller.js';
import { TelegramService } from './telegram.service.js';
import { CheckoutModule } from '../checkout/checkout.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { CatalogReadModule } from '../catalog/catalog-read.module.js';
import { RefundsModule } from '../refunds/refunds.module.js';
import { FulfillmentModule } from '../fulfillment/fulfillment.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { TelegramLinkService } from './telegram-link.service.js';

@Module({
  imports: [CatalogReadModule, CheckoutModule, PaymentsModule, RefundsModule, FulfillmentModule, CustomerAuthModule],
  providers: [TelegramService, TelegramLinkService],
  controllers: [TelegramController, TelegramLinkController],
})
export class TelegramModule {}
