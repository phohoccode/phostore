import { Module } from '@nestjs/common';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutQuoteService } from './checkout-quote.service.js';
import { CheckoutWriteService } from './checkout-write.service.js';
@Module({
  imports: [CustomerAuthModule],
  controllers: [CheckoutController],
  providers: [CheckoutQuoteService, CheckoutWriteService],
})
export class CheckoutModule {}
