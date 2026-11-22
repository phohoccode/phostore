import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import {
  AdminAnnouncementsController,
  PublicAnnouncementsController,
} from './announcements.controller.js';
import { AnnouncementsService } from './announcements.service.js';

@Module({
  imports: [AdminAuthModule],
  providers: [AnnouncementsService],
  controllers: [PublicAnnouncementsController, AdminAnnouncementsController],
})
export class AnnouncementsModule {}
