import { NextRequest } from 'next/server';
import { getCustomerBearerToken } from '@/lib/server/customer-auth';
import { proxyCustomerDownload } from '@/lib/server/customer-dashboard-api';
import {
  customerDownload,
  customerLinkDownload,
  hasCustomerLinkSession,
} from '@/lib/server/customer-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ publicCode: string }> },
) {
  // Link downloads carry a separate CSRF header. Prefer that grant path when
  // both the Telegram and Customer Auth cookies exist in one browser.
  if (hasCustomerLinkSession(request) && request.headers.has('x-customer-csrf'))
    return customerLinkDownload(request, (await params).publicCode);
  try {
    if (await getCustomerBearerToken(request)) {
      return await proxyCustomerDownload(request, (await params).publicCode);
    }
  } catch {
    /* Fall through to the legacy one-time-link session path */
  }
  return customerDownload(request, (await params).publicCode);
}
