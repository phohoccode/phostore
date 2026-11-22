import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
import { dispatchSupplierRead } from './admin-bff-supplier-read';
import { dispatchCatalogRead } from './admin-bff-catalog-read';
import { dispatchContentRead } from './admin-bff-content-read';
import { dispatchPaymentRead } from './admin-bff-payment-read';
import { dispatchFulfillmentRead } from './admin-bff-fulfillment-read';
import { dispatchOrderRead } from './admin-bff-order-read';
import { dispatchOverviewRead } from './admin-bff-overview-read';
import { dispatchCustomerWalletRead } from './admin-bff-customer-wallet-read';

/** Security gates live in the gateway; each read domain owns only its query and response mapping. */
export async function dispatchAdminReadRoute(input: AdminBffContext): Promise<NextResponse> {
  for (const dispatch of [
    dispatchSupplierRead,
    dispatchCatalogRead,
    dispatchContentRead,
    dispatchPaymentRead,
    dispatchFulfillmentRead,
    dispatchOrderRead,
    dispatchOverviewRead,
    dispatchCustomerWalletRead,
  ]) {
    const response = await dispatch(input);
    if (response) return response;
  }
  return input.errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', input.requestId);
}
