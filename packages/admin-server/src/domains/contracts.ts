import type { CatalogAdminApi } from './catalog.js';
import type { SupplierAdminApi } from './supplier.js';
import type { WalletAdminApi } from './wallet.js';
import type { CanbosoAdminApi } from './canboso.js';
import type { VuaviaAdminApi } from './vuavia.js';
import type { PaymentAdminApi } from './payment.js';
import type { FulfillmentAdminApi } from './fulfillment.js';
import type { OrderAdminApi } from './order.js';
import type { CustomerAdminApi } from './customer.js';
import type { OverviewAdminApi } from './overview.js';
import type { SettingsAdminApi } from './settings.js';
import type { ContentAdminApi } from './content.js';

export interface AdminServerApi
  extends
    CatalogAdminApi,
    SupplierAdminApi,
    WalletAdminApi,
    CanbosoAdminApi,
    VuaviaAdminApi,
    PaymentAdminApi,
    FulfillmentAdminApi,
    OrderAdminApi,
    CustomerAdminApi,
    OverviewAdminApi,
    SettingsAdminApi,
    ContentAdminApi {}

export type { CatalogAdminApi } from './catalog.js';
export type { SupplierAdminApi } from './supplier.js';
export type { WalletAdminApi } from './wallet.js';
export type { CanbosoAdminApi } from './canboso.js';
export type { VuaviaAdminApi } from './vuavia.js';
export type { PaymentAdminApi } from './payment.js';
export type { FulfillmentAdminApi } from './fulfillment.js';
export type { OrderAdminApi } from './order.js';
export type { CustomerAdminApi } from './customer.js';
export type { OverviewAdminApi } from './overview.js';
export type { SettingsAdminApi } from './settings.js';
export type { ContentAdminApi } from './content.js';
