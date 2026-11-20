import { NextRequest } from 'next/server';
import { customerDetail, hasCustomerLinkSession } from '@/lib/server/customer-orders';
import { getCustomerBearerToken } from '@/lib/server/customer-auth';
import { proxyCustomerApi } from '@/lib/server/customer-dashboard-api';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ publicCode: string }> },
) {
  const linkSession = hasCustomerLinkSession(request);
  try {
    if (await getCustomerBearerToken(request)) {
      const response = await proxyCustomerApi(
        request,
        `orders/${encodeURIComponent((await params).publicCode)}`,
      );
      // Older customer-link bundles used this generic route. If a different
      // Customer Auth identity gets a deliberate 404, recover only through a
      // present Telegram grant; CustomerOrderAccess still enforces ownership.
      if (response.status !== 404 || !linkSession) return response;
      const linked = await customerDetail(request, (await params).publicCode);
      return linked.status === 200 ? linked : response;
    }
  } catch {
    /* Fall through to the legacy one-time-link session path. */
  }
  return customerDetail(request, (await params).publicCode);
}
