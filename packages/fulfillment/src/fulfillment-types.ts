import type { QueryResultRow } from 'pg';
import type { CustomerRepositoryOptions } from '@sumistore/customer';
import type { PurchaseInput } from '@sumistore/sumistore';

export type Row = QueryResultRow;
export type FulfillmentOptions = {
  purchaseAdapters?: import('./purchase-adapters.js').SupplierPurchaseAdapters;
  enabled: true;
  mode: 'TEST' | 'LIVE';
  fixtureTag: 'P05_SYNTHETIC_V1' | 'P08_LIVE';
  testOwnerIds: string[];
  keyring: Readonly<Record<string, string>>;
  currentKeyVersion: string;
  customer: CustomerRepositoryOptions;
  leaseSeconds?: number;
  maxDeliveryAttempts?: number;
};
export type TestFulfillmentOptions = FulfillmentOptions & {
  mode: 'TEST';
  fixtureTag: 'P05_SYNTHETIC_V1';
};
export type Claim = {
  supplierId: string;
  jobId: string;
  token: string;
  orderId: string;
  purchaseId: string;
  attemptId: string;
  input: PurchaseInput;
  ownerId: string;
  publicCode: string;
  title: string;
  channel: 'WEBSITE' | 'TELEGRAM';
  fulfillmentId?: string;
  partNo?: number;
};
