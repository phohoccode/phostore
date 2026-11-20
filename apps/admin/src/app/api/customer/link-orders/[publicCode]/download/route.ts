import { NextRequest } from 'next/server';
import { customerLinkDownload } from '@/lib/server/customer-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ publicCode: string }> },
) {
  return customerLinkDownload(request, (await params).publicCode);
}
