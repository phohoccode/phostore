import { Module } from '@nestjs/common';
import { AdminAuthGuard, AdminRequestIdentity } from './admin-auth.js';

@Module({
  providers: [AdminAuthGuard, AdminRequestIdentity],
  exports: [AdminAuthGuard, AdminRequestIdentity],
})
export class AdminAuthModule {}
