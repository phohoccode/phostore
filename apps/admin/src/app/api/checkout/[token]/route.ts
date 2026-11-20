import { NextRequest } from 'next/server';
import { proxyGetCheckoutStatus } from '@/lib/server/checkout-api';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  return proxyGetCheckoutStatus(request, (await params).token);
}
