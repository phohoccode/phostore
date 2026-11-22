import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { PaymentV2Service } from './payment-service.js';
import { PaymentInboxService } from './payment-inbox.service.js';
import { PaymentWebhookVerifier } from './payment-verifier.js';
import { PaymentMaintenanceService } from './payment-maintenance.service.js';
import { PaymentRedirectController } from './payment-redirect.controller.js';
import { PaymentProviderService } from './payment-provider.service.js';
import { WebsitePaymentService } from './website-payment.service.js';
import {
  PaymentWebhookController,
  CustomerPaymentController,
  AdminPaymentController,
} from './payment.controller.js';
@Module({
  imports: [AdminAuthModule, CustomerAuthModule],
  providers: [
    PaymentV2Service,
    PaymentInboxService,
    PaymentWebhookVerifier,
    PaymentProviderService,
    PaymentMaintenanceService,
    WebsitePaymentService,
  ],
  controllers: [
    PaymentWebhookController,
    CustomerPaymentController,
    AdminPaymentController,
    PaymentRedirectController,
  ],
  exports: [PaymentMaintenanceService, PaymentInboxService, PaymentProviderService, PaymentV2Service, WebsitePaymentService],
})
export class PaymentsModule {}
