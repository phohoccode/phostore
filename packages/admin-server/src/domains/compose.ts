import { createCatalogAdminApi } from './catalog.js';
import { createSupplierAdminApi } from './supplier.js';
import { createWalletAdminApi } from './wallet.js';
import { createCanbosoAdminApi } from './canboso.js';
import { createVuaviaAdminApi } from './vuavia.js';
import { createPaymentAdminApi } from './payment.js';
import { createFulfillmentAdminApi } from './fulfillment.js';
import { createOrderAdminApi } from './order.js';
import { createCustomerAdminApi } from './customer.js';
import { createOverviewAdminApi } from './overview.js';
import { createSettingsAdminApi } from './settings.js';
import { createContentAdminApi } from './content.js';
import type { AdminServerApi } from './contracts.js';
import type { AdminServerTransport } from '../transport.js';

export function composeAdminServerApi(transport: AdminServerTransport): AdminServerApi {
  return {
    ...createCatalogAdminApi(transport),
    ...createSupplierAdminApi(transport),
    ...createWalletAdminApi(transport),
    ...createCanbosoAdminApi(transport),
    ...createVuaviaAdminApi(transport),
    ...createPaymentAdminApi(transport),
    ...createFulfillmentAdminApi(transport),
    ...createOrderAdminApi(transport),
    ...createCustomerAdminApi(transport),
    ...createOverviewAdminApi(transport),
    ...createSettingsAdminApi(transport),
    ...createContentAdminApi(transport),
  } satisfies AdminServerApi;
}
