import { NextRequest } from 'next/server';
import { proxyCheckoutQuote } from '@/lib/server/checkout-api';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return proxyCheckoutQuote(request);
}
