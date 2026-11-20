import { NextRequest } from 'next/server';
import { proxyCustomerApi } from '@/lib/server/customer-dashboard-api';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ publicCode: string }> },
) {
  return proxyCustomerApi(
    request,
    `orders/${encodeURIComponent((await params).publicCode)}/delivery`,
  );
}
