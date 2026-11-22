import { NextRequest } from 'next/server';
import { proxyCustomerWalletGet } from '@/lib/server/customer-wallet-api';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return proxyCustomerWalletGet(request, 'wallet/transactions');
}
