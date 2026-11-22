import { NextRequest } from 'next/server';
import {
  proxyCustomerWalletGet,
  proxyCustomerWalletPost,
} from '@/lib/server/customer-wallet-api';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return proxyCustomerWalletGet(request, 'wallet/topups');
}

export async function POST(request: NextRequest) {
  return proxyCustomerWalletPost(request, 'wallet/topups');
}
