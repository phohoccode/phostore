import { NextRequest, NextResponse } from 'next/server';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';
export async function proxyPublicAnnouncements(request: NextRequest): Promise<NextResponse> {
  try {
    const target = new URL('/public/announcements', API_ORIGIN);
    target.search = new URL(request.url).search;
    const response = await fetch(target, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { accept: 'application/json' },
    });
    return new NextResponse(await response.text(), {
      status: response.status,
      headers: {
        'cache-control': 'no-store',
        'content-type': response.headers.get('content-type') || 'application/json',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: 'ANNOUNCEMENTS_API_UNAVAILABLE' } },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
