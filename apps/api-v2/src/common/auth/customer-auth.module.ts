import { Module } from '@nestjs/common';
import { CustomerAuthGuard, CustomerRequestIdentity } from './customer-auth.js';
import { SupabaseAuthModule } from './supabase-auth.module.js';
@Module({
  imports: [SupabaseAuthModule],
  providers: [CustomerAuthGuard, CustomerRequestIdentity],
  exports: [CustomerAuthGuard, CustomerRequestIdentity, SupabaseAuthModule],
})
export class CustomerAuthModule {}
