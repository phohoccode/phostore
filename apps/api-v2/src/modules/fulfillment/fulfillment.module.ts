import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { FulfillmentV2Service } from './fulfillment.service.js';
import { FulfillmentEvidenceVerifier } from './fulfillment-verifier.js';
import { FulfillmentInboxService } from './fulfillment-inbox.service.js';
import { FulfillmentCapabilities } from './fulfillment-registry.js';
import { FulfillmentDeliveryService } from './fulfillment-delivery.service.js';
import { NativeSupplierProviderRegistry } from './supplier-providers.js';
import { FulfillmentDispatchService } from './fulfillment-dispatch.service.js';
import { CustomerArtifactService } from './customer-artifact.service.js';
import { WebsiteDeliveryService } from './website-delivery.service.js';
import { HistoricalPurchaseRecoveryService } from './historical-purchase-recovery.service.js';
import { HistoricalDeliveryService } from './historical-delivery.service.js';
import {
  FulfillmentWebhookController,
  CustomerFulfillmentController,
  CustomerArtifactController,
  AdminFulfillmentController,
  AdminFulfillmentReadController,
} from './fulfillment.controller.js';
@Module({
  imports: [AdminAuthModule, CustomerAuthModule],
  providers: [
    FulfillmentV2Service,
    FulfillmentEvidenceVerifier,
    FulfillmentInboxService,
    FulfillmentCapabilities,
    FulfillmentDeliveryService,
    NativeSupplierProviderRegistry,
    FulfillmentDispatchService,
    CustomerArtifactService,
    WebsiteDeliveryService,
    HistoricalPurchaseRecoveryService,
    HistoricalDeliveryService,
  ],
  controllers: [
    FulfillmentWebhookController,
    CustomerFulfillmentController,
    CustomerArtifactController,
    AdminFulfillmentController,
    AdminFulfillmentReadController,
  ],
  exports: [
    FulfillmentDispatchService, FulfillmentInboxService, FulfillmentV2Service,
    WebsiteDeliveryService, HistoricalDeliveryService,
  ],
})
export class FulfillmentModule {}
