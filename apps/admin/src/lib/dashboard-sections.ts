import type { AdminDataProvider } from './admin-data/contracts';
import type { AdminOverview } from '@/types/dashboard-view';

type Result<K extends keyof AdminDataProvider> = AdminDataProvider[K] extends (
  ...args: never[]
) => infer R
  ? Awaited<R>
  : never;

export type DashboardSection =
  'overview' | 'orders' | 'paymentHealth' | 'fulfillmentHealth' | 'catalogStats' | 'wallets';

/** Deliver each independent read immediately; never let an optional service gate the page. */
export async function loadDashboardSections(
  provider: Pick<
    AdminDataProvider,
    | 'getOverview'
    | 'getOrders'
    | 'getPaymentHealth'
    | 'getFulfillmentHealth'
    | 'getCatalogProductStats'
    | 'getCanbosoBalance'
    | 'getSupplierWallet'
    | 'getVuaviaBalance'
    | 'getNghienaiBalance'
    | 'getLehaiBalance'
  >,
  handlers: {
    overview: (data: AdminOverview) => void;
    orders: (data: Result<'getOrders'>) => void;
    paymentHealth: (data: Result<'getPaymentHealth'>) => void;
    fulfillmentHealth: (data: Result<'getFulfillmentHealth'>) => void;
    catalogStats: (data: Result<'getCatalogProductStats'>) => void;
    wallets: (data: {
      sumi: Result<'getSupplierWallet'> | null;
      canboso: Result<'getCanbosoBalance'> | null;
      vuavia: Result<'getVuaviaBalance'> | null;
      nghienai: Result<'getNghienaiBalance'> | null;
      lehai: Result<'getLehaiBalance'> | null;
      errors: {
        sumi?: unknown;
        canboso?: unknown;
        vuavia?: unknown;
        nghienai?: unknown;
        lehai?: unknown;
      };
    }) => void;
    error: (section: DashboardSection, error: unknown) => void;
    signal: AbortSignal;
  },
): Promise<void> {
  const { signal } = handlers;
  if (signal.aborted) return;
  async function read<T>(
    section: DashboardSection,
    call: () => Promise<T>,
    deliver: (data: T) => void,
  ) {
    try {
      const data = await call();
      if (!signal.aborted) deliver(data);
    } catch (error) {
      if (!signal.aborted) handlers.error(section, error);
    }
  }
  await Promise.all([
    read('overview', () => provider.getOverview(undefined, { signal }), handlers.overview),
    read('orders', () => provider.getOrders({ page: 1, limit: 5 }, { signal }), handlers.orders),
    read('paymentHealth', () => provider.getPaymentHealth({ signal }), handlers.paymentHealth),
    read(
      'fulfillmentHealth',
      () => provider.getFulfillmentHealth({ signal }),
      handlers.fulfillmentHealth,
    ),
    read('catalogStats', () => provider.getCatalogProductStats({ signal }), handlers.catalogStats),
    read(
      'wallets',
      async () => {
        const results = await Promise.allSettled([
          provider.getSupplierWallet({ signal }),
          provider.getCanbosoBalance({ signal }),
          provider.getVuaviaBalance({ signal }),
          provider.getNghienaiBalance({ signal }),
          provider.getLehaiBalance({ signal }),
        ]);
        const [sumi, canboso, vuavia, nghienai, lehai] = results;
        const errors: {
          sumi?: unknown;
          canboso?: unknown;
          vuavia?: unknown;
          nghienai?: unknown;
          lehai?: unknown;
        } = {};
        for (const [index, source] of (
          ['sumi', 'canboso', 'vuavia', 'nghienai', 'lehai'] as const
        ).entries()) {
          const result = results[index]!;
          if (result.status === 'rejected') {
            errors[source] = result.reason;
            if (!signal.aborted) handlers.error('wallets', result.reason);
          }
        }
        return {
          sumi: sumi.status === 'fulfilled' ? sumi.value : null,
          canboso: canboso.status === 'fulfilled' ? canboso.value : null,
          vuavia: vuavia.status === 'fulfilled' ? vuavia.value : null,
          nghienai: nghienai.status === 'fulfilled' ? nghienai.value : null,
          lehai: lehai.status === 'fulfilled' ? lehai.value : null,
          errors,
        };
      },
      handlers.wallets,
    ),
  ]);
}
