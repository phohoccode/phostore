import { Module } from '@nestjs/common';
import { AdminAuthGuard, AdminRequestIdentity } from './admin-auth.js';
import { SupabaseAuthModule } from './supabase-auth.module.js';

@Module({
  imports: [SupabaseAuthModule],
  providers: [AdminAuthGuard, AdminRequestIdentity],
  exports: [AdminAuthGuard, AdminRequestIdentity, SupabaseAuthModule],
})
export class AdminAuthModule {}
