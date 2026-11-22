import { NextRequest } from 'next/server';
import { proxyCustomerWalletGet } from '@/lib/server/customer-wallet-api';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return proxyCustomerWalletGet(request, `wallet/topups/${encodeURIComponent(id)}`);
}
