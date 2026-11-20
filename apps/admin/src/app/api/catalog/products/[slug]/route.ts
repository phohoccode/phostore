import { NextRequest } from 'next/server';
import { proxyPublicCatalog } from '@/lib/server/catalog-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  return proxyPublicCatalog(request, `products/${encodeURIComponent((await params).slug)}`);
}
