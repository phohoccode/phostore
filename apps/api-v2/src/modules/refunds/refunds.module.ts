import { Module } from '@nestjs/common';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { CustomerRefundController } from './refunds.controller.js';
import { CustomerRefundService } from './customer-refund.service.js';

@Module({
  imports: [CustomerAuthModule],
  controllers: [CustomerRefundController],
  providers: [CustomerRefundService],
  exports: [CustomerRefundService],
})
export class RefundsModule {}
