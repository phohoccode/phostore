import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { PaymentV2Service } from './payment-service.js';
import { PaymentInboxService } from './payment-inbox.service.js';
import { PaymentWebhookVerifier } from './payment-verifier.js';
import {
  PaymentWebhookController,
  CustomerPaymentController,
  AdminPaymentController,
} from './payment.controller.js';
@Module({
  imports: [AdminAuthModule, CustomerAuthModule],
  providers: [PaymentV2Service, PaymentInboxService, PaymentWebhookVerifier],
  controllers: [PaymentWebhookController, CustomerPaymentController, AdminPaymentController],
})
export class PaymentsModule {}
