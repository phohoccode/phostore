import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

/**
 * V1 payment maintenance wired into the Nest lifecycle. It is deliberately
 * owned by the V2 worker gate so loading the legacy runtime never starts a
 * second expiry/reconciliation loop while V1 remains the owner.
 */
@Injectable()
export class LegacyPaymentMaintenanceService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
  ) {}
  onApplicationBootstrap() {
    if (
      !this.config.API_V2_WORKER_ENABLED ||
      this.config.API_V2_WORKER_OWNER !== 'V2' ||
      !this.runtime.payments?.enabled
    )
      return;
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = (async () => {
        await this.runtime.payments!.expireDue();
        await this.runtime.payments!.drain();
        await this.runtime.payments!.recoverPending();
        await this.runtime.payments!.recoverCancellations();
      })()
        .catch(() => undefined)
        .finally(() => {
          this.running = undefined;
        });
    }, 15_000);
    this.timer.unref();
  }
  async onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }
}
