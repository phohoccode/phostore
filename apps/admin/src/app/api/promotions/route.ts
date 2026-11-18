import { NextResponse } from 'next/server';
import '@/lib/server/workspace-env';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  try {
    const origin = process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';
    const response = await fetch(new URL('/public/promotions', origin), { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    return NextResponse.json(await response.json(), { status: response.status, headers });
  } catch {
    return NextResponse.json({ error: { code: 'DISCOUNTS_UNAVAILABLE' } }, { status: 503, headers });
  }
}
