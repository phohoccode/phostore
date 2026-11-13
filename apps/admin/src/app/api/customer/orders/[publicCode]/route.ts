import { NextRequest } from 'next/server';
import { customerDetail } from '@/lib/server/customer-orders';
import { getCustomerBearerToken } from '@/lib/server/customer-auth';
import { proxyCustomerApi } from '@/lib/server/customer-dashboard-api';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest, { params }: { params: { publicCode: string } }) {
  try {
    if (await getCustomerBearerToken(request))
      return proxyCustomerApi(request, `orders/${encodeURIComponent(params.publicCode)}`);
  } catch {
    /* Fall through to the legacy one-time-link session path. */
  }
  return customerDetail(request, params.publicCode);
}
