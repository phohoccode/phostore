import { NextRequest, NextResponse } from 'next/server';
import {
  authErrorResponse,
  beginTelegramLogin,
  bindCustomerOAuthStart,
  enforceCustomerRateLimit,
  getCustomerSession,
  safeCustomerRedirect,
} from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  try {
    await enforceCustomerRateLimit(request, 'telegram-start');
    const mode = request.nextUrl.searchParams.get('mode');
    const session = mode === 'link' ? await getCustomerSession(request) : null;
    if (mode === 'link' && !session) throw new Error('SESSION_EXPIRED');
    const next = safeCustomerRedirect(
      request.nextUrl.searchParams.get('next') ||
        (mode === 'link' ? '/account/telegram' : '/account'),
    );
    const { url, verifier } = await beginTelegramLogin(next, session?.customerId);
    if (request.nextUrl.searchParams.get('probe') === '1') {
      return NextResponse.json(
        { data: { available: true } },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const bound = await bindCustomerOAuthStart(
      request,
      { url, verifier },
      'TELEGRAM_OIDC',
      next,
      session?.customerId,
    );
    const response = NextResponse.redirect(bound.url);
    response.cookies.set(bound.cookieName, verifier, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    return response;
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json(
      { error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }
}
