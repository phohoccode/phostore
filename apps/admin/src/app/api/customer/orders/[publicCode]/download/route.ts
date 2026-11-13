import { NextRequest } from 'next/server';
import { getCustomerBearerToken } from '@/lib/server/customer-auth';
import { proxyCustomerDownload } from '@/lib/server/customer-dashboard-api';
import { customerDownload } from '@/lib/server/customer-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: { publicCode: string } }) {
  try {
    if (await getCustomerBearerToken(request)) {
      return await proxyCustomerDownload(request, params.publicCode);
    }
  } catch {
    /* Fall through to the legacy one-time-link session path */
  }
  return customerDownload(request, params.publicCode);
}
