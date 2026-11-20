import { Module } from '@nestjs/common';
import { SupabaseUserVerifier } from './supabase-user.service.js';
@Module({ providers: [SupabaseUserVerifier], exports: [SupabaseUserVerifier] })
export class SupabaseAuthModule {}
