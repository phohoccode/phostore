import type { CatalogDataProvider } from './catalog';
import type { SupplierDataProvider } from './supplier';
import type { WalletDataProvider } from './wallet';
import type { CanbosoDataProvider } from './canboso';
import type { VuaviaDataProvider } from './vuavia';
import type { NghienaiDataProvider } from './nghienai';
import type { LehaiDataProvider } from './lehai';
import type { PaymentDataProvider } from './payment';
import type { FulfillmentDataProvider } from './fulfillment';
import type { OrderDataProvider } from './order';
import type { CustomerDataProvider } from './customer';
import type { OverviewDataProvider } from './overview';
import type { SettingsDataProvider } from './settings';
import type { ContentDataProvider } from './content';

/** Public compatibility contract; individual domains can be consumed independently. */
export interface AdminDataProvider
  extends
    CatalogDataProvider,
    SupplierDataProvider,
    WalletDataProvider,
    CanbosoDataProvider,
    VuaviaDataProvider,
    NghienaiDataProvider,
    LehaiDataProvider,
    PaymentDataProvider,
    FulfillmentDataProvider,
    OrderDataProvider,
    CustomerDataProvider,
    OverviewDataProvider,
    SettingsDataProvider,
    ContentDataProvider {}

export type { CatalogDataProvider } from './catalog';
export type { SupplierDataProvider } from './supplier';
export type { CanbosoDataProvider } from './canboso';
export type { VuaviaDataProvider } from './vuavia';
export type { NghienaiDataProvider } from './nghienai';
export type { LehaiDataProvider } from './lehai';
export type { PaymentDataProvider } from './payment';
export type { FulfillmentDataProvider } from './fulfillment';
export type { OrderDataProvider } from './order';
export type { CustomerDataProvider } from './customer';
export type { OverviewDataProvider } from './overview';
export type { SettingsDataProvider } from './settings';
export type { ContentDataProvider } from './content';
export type { WalletDataProvider } from './wallet';
export type { RequestOptions } from './request-options';
export type {
  CatalogCategory,
  CatalogProductPage,
  CatalogProductPatch,
  CatalogSyncInput,
} from './catalog';
