import { NextRequest } from 'next/server';
import { customerLinkDownload } from '@/lib/server/customer-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function POST(request: NextRequest, { params }: { params: { publicCode: string } }) {
  return customerLinkDownload(request, params.publicCode);
}
