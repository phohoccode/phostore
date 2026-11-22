import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { BotContentController } from './bot-content.controller.js';
import { BotContentService } from './bot-content.service.js';

@Module({
  imports: [AdminAuthModule],
  providers: [BotContentService],
  controllers: [BotContentController],
})
export class BotContentModule {}
