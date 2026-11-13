import { NextRequest } from 'next/server';
import { proxyCustomerApi } from '@/lib/server/customer-dashboard-api';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: NextRequest, { params }: { params: { publicCode: string } }) {
  return proxyCustomerApi(request, `orders/${encodeURIComponent(params.publicCode)}/delivery`);
}
