import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { AdminSessionController } from './admin-session.controller.js';
import { AdminSessionService } from './admin-session.service.js';

@Module({
  imports: [AdminAuthModule],
  controllers: [AdminSessionController],
  providers: [AdminSessionService],
})
export class AdminSessionModule {}
