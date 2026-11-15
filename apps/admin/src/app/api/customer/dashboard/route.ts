import { NextRequest } from 'next/server';
import { proxyCustomerApi } from '@/lib/server/customer-dashboard-api';

export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  return proxyCustomerApi(request, 'dashboard');
}
