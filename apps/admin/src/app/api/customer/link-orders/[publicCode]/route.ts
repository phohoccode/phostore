import { NextRequest } from 'next/server';
import { customerDetail } from '@/lib/server/customer-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Authorization is exclusively the order grant established by redeeming a Bot link.
export function GET(request: NextRequest, { params }: { params: { publicCode: string } }) {
  return customerDetail(request, params.publicCode);
}
