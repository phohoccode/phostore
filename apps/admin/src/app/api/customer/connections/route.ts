import { NextRequest } from 'next/server';
import { proxyCustomerApi } from '@/lib/server/customer-dashboard-api';
export async function GET(request: NextRequest) {
  return proxyCustomerApi(request, 'connections');
}
