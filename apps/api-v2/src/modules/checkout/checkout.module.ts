import { Module } from '@nestjs/common';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { CheckoutController, WebsiteCartQuoteController, WebsiteCheckoutController } from './checkout.controller.js';
import { CheckoutQuoteService } from './checkout-quote.service.js';
import { CheckoutWriteService } from './checkout-write.service.js';
import { PaymentsModule } from '../payments/payments.module.js';
@Module({
  imports: [CustomerAuthModule, PaymentsModule],
  controllers: [CheckoutController, WebsiteCartQuoteController, WebsiteCheckoutController],
  providers: [CheckoutQuoteService, CheckoutWriteService],
  exports: [CheckoutQuoteService, CheckoutWriteService],
})
export class CheckoutModule {}
