import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { OperationalWorkerService } from './operational-worker.service.js';
import { WorkerController } from './worker.controller.js';

@Module({
  imports: [AdminAuthModule],
  providers: [OperationalWorkerService],
  controllers: [WorkerController],
})
export class WorkerModule {}
