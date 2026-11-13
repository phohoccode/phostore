import { NextRequest } from 'next/server';
import { proxyPublicCatalog } from '@/lib/server/catalog-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  return proxyPublicCatalog(request, `products/${encodeURIComponent(params.slug)}`);
}
