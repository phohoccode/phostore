import { NextRequest, NextResponse } from 'next/server';
import { authErrorResponse, beginTelegramLogin, enforceCustomerRateLimit, getCustomerSession, safeCustomerRedirect } from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  try {
    await enforceCustomerRateLimit(request, 'telegram-start');
    const mode = request.nextUrl.searchParams.get('mode');
    const session = mode === 'link' ? await getCustomerSession(request) : null;
    if (mode === 'link' && !session) throw new Error('SESSION_EXPIRED');
    const isLocal = ['localhost', '127.0.0.1'].includes(request.nextUrl.hostname);
    const originOverride = isLocal ? request.nextUrl.origin : undefined;
    const { url, verifier } = await beginTelegramLogin(
      safeCustomerRedirect(request.nextUrl.searchParams.get('next') || (mode === 'link' ? '/account/telegram' : '/account')),
      session?.customerId,
      originOverride,
    );
    if (request.nextUrl.searchParams.get('probe') === '1') {
      return NextResponse.json({ data: { available: true } }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const response = NextResponse.redirect(url);
    response.cookies.set('customer_telegram_pkce', verifier, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 600 });
    return response;
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json({ error: { code: mapped.code, message: mapped.message } }, { status: mapped.status });
  }
}
