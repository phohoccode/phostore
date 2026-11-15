import { NextRequest, NextResponse } from 'next/server';
import {
  authErrorResponse,
  completeGoogleLogin,
  completeRecovery,
  completeSignup,
  completeTelegramLogin,
  getCustomerSession,
  GOOGLE_PKCE_COOKIE,
  TELEGRAM_PKCE_COOKIE,
} from '@/lib/server/customer-auth';
import { customerRedirectUrl } from '@/lib/server/customer-web-url';
export const dynamic = 'force-dynamic';

function clearPkceCookies(response: NextResponse): void {
  for (const name of [GOOGLE_PKCE_COOKIE, TELEGRAM_PKCE_COOKIE]) {
    response.cookies.set(name, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }
}

export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(
    customerRedirectUrl('/login?error=AUTH_CALLBACK_INVALID', request.url),
  );
  try {
    if (request.nextUrl.searchParams.get('error')) throw new Error('AUTH_STATE_INVALID');
    const state = request.nextUrl.searchParams.get('state') || '';
    const code = request.nextUrl.searchParams.get('code') || '';
    const provider =
      request.nextUrl.searchParams.get('provider') || request.nextUrl.searchParams.get('type');
    const googleVerifier = request.cookies.get(GOOGLE_PKCE_COOKIE)?.value || null;
    const telegramVerifier = request.cookies.get(TELEGRAM_PKCE_COOKIE)?.value || null;
    let next: string;
    if (provider === 'recovery') next = await completeRecovery(state, code, response);
    else if (provider === 'signup') next = await completeSignup(state, code, response);
    else if (
      provider === 'google' ||
      (!provider && googleVerifier && !telegramVerifier)
    ) {
      next = await completeGoogleLogin(
        code,
        googleVerifier,
        response,
        request.nextUrl.searchParams.get('next') || '/account',
      );
    } else if (!provider && googleVerifier && telegramVerifier) {
      // Without the explicit marker, two active PKCE cookies are ambiguous;
      // fail closed instead of exchanging a code with the wrong verifier.
      throw new Error('AUTH_STATE_INVALID');
    } else if (!provider || provider === 'telegram' || provider === 'custom:telegram') {
      const linkSession =
        request.nextUrl.searchParams.get('mode') === 'link'
          ? await getCustomerSession(request)
          : null;
      if (request.nextUrl.searchParams.get('mode') === 'link' && !linkSession)
        throw new Error('SESSION_EXPIRED');
      next = await completeTelegramLogin(
        code,
        telegramVerifier,
        response,
        request.nextUrl.searchParams.get('next') || '/account',
        linkSession?.customerId,
      );
    } else {
      throw new Error('AUTH_STATE_INVALID');
    }
    return NextResponse.redirect(customerRedirectUrl(next, request.url), { headers: response.headers });
  } catch (error) {
    const mapped = authErrorResponse(error);
    clearPkceCookies(response);
    return NextResponse.redirect(
      customerRedirectUrl(`/login?error=${encodeURIComponent(mapped.code)}`, request.url),
      { headers: response.headers },
    );
  }
}
