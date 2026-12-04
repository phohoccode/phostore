import {
  SUPPLIER_SYNC_INTERVAL_SECONDS,
  type CanbosoReadService,
  type LehaiReadService,
  type NghienaiReadService,
  type SupplierBalanceSync,
  type VuaviaReadService,
} from '@sumistore/catalog';

export const CATALOG_INTERVALS = SUPPLIER_SYNC_INTERVAL_SECONDS;
const PARTNER_VALID_INTERVALS = new Set<number>(CATALOG_INTERVALS);

type PartnerSupplierKey = 'vuavia' | 'nghienai' | 'lehai' | 'canboso';
type PartnerSnapshotEndpoint = 'products' | 'balance';

type PartnerRefreshService = {
  isConfigured?: boolean;
  refreshMetadata(endpoint: PartnerSnapshotEndpoint): Promise<unknown>;
};

type PartnerDescriptor = {
  id: PartnerSupplierKey;
  mode: 'async' | 'sync';
  requireConfigured: boolean;
  failCode: string;
  event?: string;
  select: () => PartnerRefreshService | undefined;
};

type PartnerScheduleState = {
  nextRunAt: number;
  prevInterval: number;
  pending: Promise<void> | undefined;
};

function partnerIntervalSeconds(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) && PARTNER_VALID_INTERVALS.has(raw)
    ? raw
    : 60;
}

function adjustPartnerNextRun(
  prevSeconds: number,
  nextSeconds: number,
  currentNextAt: number,
  now: number,
): number {
  if (nextSeconds === 0) return 0;
  if (prevSeconds === 0) return now;
  if (prevSeconds !== nextSeconds) return Math.min(currentNextAt || now, now + nextSeconds * 1000);
  return currentNextAt;
}

function safeErrorCode(error: unknown, fallback: string): string {
  const rawCode = error instanceof Error ? error.message : '';
  return /^[A-Z0-9_:-]{1,80}$/.test(rawCode) ? rawCode : fallback;
}

/** Manages data-driven read snapshot and balance scheduling across all configured partners. */
export function createPartnerScheduleCoordinator(options: {
  canbosoRead?: CanbosoReadService | undefined;
  vuaviaRead?: VuaviaReadService | undefined;
  nghienaiRead?: NghienaiReadService | undefined;
  lehaiRead?: LehaiReadService | undefined;
  balanceSync?: SupplierBalanceSync | undefined;
  now?: (() => number) | undefined;
}) {
  const descriptors: readonly PartnerDescriptor[] = [
    {
      id: 'vuavia',
      mode: 'async',
      requireConfigured: true,
      failCode: 'VUAVIA_REFRESH_FAILED',
      select: () => options.vuaviaRead,
    },
    {
      id: 'nghienai',
      mode: 'async',
      requireConfigured: true,
      failCode: 'NGHIENAI_REFRESH_FAILED',
      select: () => options.nghienaiRead,
    },
    {
      id: 'lehai',
      mode: 'async',
      requireConfigured: true,
      failCode: 'LEHAI_REFRESH_FAILED',
      select: () => options.lehaiRead,
    },
    {
      id: 'canboso',
      mode: 'sync',
      requireConfigured: false,
      failCode: 'CANBOSO_READ_FAILED',
      event: 'canboso.refresh.failed',
      select: () => options.canbosoRead,
    },
  ];

  const stateByPartner = new Map<PartnerSupplierKey, PartnerScheduleState>(
    descriptors.map((d) => [d.id, { nextRunAt: 0, prevInterval: 60, pending: undefined }]),
  );
  let nextMultiSupplierBalanceAt = 0;

  async function runPartnerEndpoints(
    descriptor: PartnerDescriptor,
    service: PartnerRefreshService,
    endpoints: readonly PartnerSnapshotEndpoint[],
  ): Promise<void> {
    for (const endpoint of endpoints) {
      try {
        await service.refreshMetadata(endpoint);
      } catch (error) {
        if (descriptor.event) {
          console.warn(
            JSON.stringify({
              service: 'catalog-scheduler',
              event: descriptor.event,
              endpoint,
              code: safeErrorCode(error, descriptor.failCode),
            }),
          );
        } else {
          console.warn(
            JSON.stringify({
              service: 'catalog-scheduler',
              supplierId: descriptor.id,
              endpoint,
              code: descriptor.failCode,
            }),
          );
        }
      }
    }
  }

  return {
    async runTick(rawPartnerIntervals: Record<string, unknown> | undefined, now: number) {
      const endpoints: PartnerSnapshotEndpoint[] = options.balanceSync
        ? ['products']
        : ['products', 'balance'];

      for (const descriptor of descriptors) {
        const state = stateByPartner.get(descriptor.id)!;
        const interval = partnerIntervalSeconds(rawPartnerIntervals?.[descriptor.id]);
        state.nextRunAt = adjustPartnerNextRun(state.prevInterval, interval, state.nextRunAt, now);
        state.prevInterval = interval;

        const service = descriptor.select();
        const configured = descriptor.requireConfigured ? Boolean(service?.isConfigured) : Boolean(service);
        if (!(interval > 0 && configured && service && !state.pending && now >= state.nextRunAt)) {
          continue;
        }

        const delayMs = interval * 1000;
        if (descriptor.mode === 'async') {
          state.nextRunAt = now + delayMs;
          state.pending = runPartnerEndpoints(descriptor, service, endpoints).finally(() => {
            if (!options.now) state.nextRunAt = Date.now() + delayMs;
            state.pending = undefined;
          });
        } else {
          await runPartnerEndpoints(descriptor, service, endpoints);
          state.nextRunAt = now + delayMs;
        }
      }

      if (options.balanceSync && now >= nextMultiSupplierBalanceAt) {
        try {
          const results = await options.balanceSync.refreshAll();
          for (const result of results) {
            if (result.status === 'FAILED') {
              console.warn(
                JSON.stringify({
                  service: 'catalog-scheduler',
                  event: 'supplier.balance.refresh.failed',
                  supplierId: result.supplierId,
                  code: result.errorCode,
                }),
              );
            }
          }
        } catch (error) {
          console.warn(
            JSON.stringify({
              service: 'catalog-scheduler',
              event: 'supplier.balance.refresh.failed',
              supplierId: 'all',
              code: safeErrorCode(error, 'SUPPLIER_BALANCE_REFRESH_FAILED'),
            }),
          );
        }
        nextMultiSupplierBalanceAt = now + 60_000;
      }
    },

    async drain() {
      await Promise.all(
        [...stateByPartner.values()].map((state) => state.pending).filter(Boolean),
      );
    },
  };
}
