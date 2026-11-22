import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { OrderReadService } from './order-read.service.js';
import { AdminOrderReadController, CustomerOrderReadController } from './order-read.controller.js';
@Module({
  imports: [AdminAuthModule, CustomerAuthModule, PaymentsModule],
  controllers: [AdminOrderReadController, CustomerOrderReadController],
  providers: [OrderReadService],
})
export class OrderReadModule {}
