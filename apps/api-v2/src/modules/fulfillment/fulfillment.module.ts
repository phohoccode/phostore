import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { FulfillmentV2Service } from './fulfillment.service.js';
import { FulfillmentEvidenceVerifier } from './fulfillment-verifier.js';
import { FulfillmentInboxService } from './fulfillment-inbox.service.js';
import { FulfillmentCapabilities } from './fulfillment-registry.js';
import { FulfillmentDeliveryService } from './fulfillment-delivery.service.js';
import {
  FulfillmentWebhookController,
  CustomerFulfillmentController,
  AdminFulfillmentController,
} from './fulfillment.controller.js';
@Module({
  imports: [AdminAuthModule, CustomerAuthModule],
  providers: [
    FulfillmentV2Service,
    FulfillmentEvidenceVerifier,
    FulfillmentInboxService,
    FulfillmentCapabilities,
    FulfillmentDeliveryService,
  ],
  controllers: [
    FulfillmentWebhookController,
    CustomerFulfillmentController,
    AdminFulfillmentController,
  ],
})
export class FulfillmentModule {}
