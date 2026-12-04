import { createCatalogDataProvider } from './catalog';
import { createSupplierDataProvider } from './supplier';
import { createWalletDataProvider } from './wallet';
import { createCanbosoDataProvider } from './canboso';
import { createVuaviaDataProvider } from './vuavia';
import { createNghienaiDataProvider } from './nghienai';
import { createLehaiDataProvider } from './lehai';
import { createPaymentDataProvider } from './payment';
import { createFulfillmentDataProvider } from './fulfillment';
import { createOrderDataProvider } from './order';
import { createCustomerDataProvider } from './customer';
import { createOverviewDataProvider } from './overview';
import { createSettingsDataProvider } from './settings';
import { createContentDataProvider } from './content';
import type { AdminDataProvider } from './contracts';
import type { AdminQueryClient } from '../admin-query-client';

/** One transport owns auth, CSRF, timeout and errors for every domain. */
export function composeAdminDataProvider(client: AdminQueryClient): AdminDataProvider {
  return {
    ...createCatalogDataProvider(client),
    ...createSupplierDataProvider(client),
    ...createWalletDataProvider(client),
    ...createCanbosoDataProvider(client),
    ...createVuaviaDataProvider(client),
    ...createNghienaiDataProvider(client),
    ...createLehaiDataProvider(client),
    ...createPaymentDataProvider(client),
    ...createFulfillmentDataProvider(client),
    ...createOrderDataProvider(client),
    ...createCustomerDataProvider(client),
    ...createOverviewDataProvider(client),
    ...createSettingsDataProvider(client),
    ...createContentDataProvider(client),
  } satisfies AdminDataProvider;
}
