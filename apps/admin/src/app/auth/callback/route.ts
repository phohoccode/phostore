import { NextRequest, NextResponse } from 'next/server';
import {
  authErrorResponse,
  completeGoogleLogin,
  completeRecovery,
  completeSignup,
  completeTelegramLogin,
  consumeCustomerOAuthCallback,
  customerOAuthCookieName,
  GOOGLE_PKCE_COOKIE,
  TELEGRAM_PKCE_COOKIE,
} from '@/lib/server/customer-auth';
import { customerRedirectUrl } from '@/lib/server/customer-web-url';
export const dynamic = 'force-dynamic';

function clearPkceCookies(response: NextResponse, transactionCookie?: string): void {
  for (const name of [
    GOOGLE_PKCE_COOKIE,
    TELEGRAM_PKCE_COOKIE,
    ...(transactionCookie ? [transactionCookie] : []),
  ]) {
    response.cookies.set(name, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }
}

function redirectWithCookies(url: URL, source: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url);
  // Copy each cookie explicitly: forwarding a combined Set-Cookie header can
  // drop all but the first cookie in adapters that parse Headers as one value.
  for (const cookie of source.cookies.getAll()) redirect.cookies.set(cookie);
  redirect.headers.set('Cache-Control', 'no-store, private');
  return redirect;
}

export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(
    customerRedirectUrl('/login?error=AUTH_CALLBACK_INVALID', request.url),
  );
  let transactionCookie: string | undefined;
  try {
    if (request.nextUrl.searchParams.get('error')) throw new Error('AUTH_STATE_INVALID');
    const state = request.nextUrl.searchParams.get('state') || '';
    const code = request.nextUrl.searchParams.get('code') || '';
    const provider =
      request.nextUrl.searchParams.get('provider') || request.nextUrl.searchParams.get('type');
    const appState = request.nextUrl.searchParams.get('app_state') || '';
    if (provider === 'google' || provider === 'telegram' || provider === 'custom:telegram')
      transactionCookie = customerOAuthCookieName(
        provider === 'google' ? 'GOOGLE' : 'TELEGRAM_OIDC',
        appState,
      );
    const verifier = transactionCookie
      ? request.cookies.get(transactionCookie)?.value || null
      : null;
    let next: string;
    if (provider === 'recovery') next = await completeRecovery(state, code, response);
    else if (provider === 'signup') next = await completeSignup(state, code, response);
    else if (provider === 'google') {
      const transaction = await consumeCustomerOAuthCallback(request, appState, 'GOOGLE', verifier);
      next = await completeGoogleLogin(code, verifier, response, transaction.nextPath);
    } else if (provider === 'telegram' || provider === 'custom:telegram') {
      const transaction = await consumeCustomerOAuthCallback(
        request,
        appState,
        'TELEGRAM_OIDC',
        verifier,
      );
      next = await completeTelegramLogin(
        code,
        verifier,
        response,
        transaction.nextPath,
        transaction.customerId,
      );
    } else {
      throw new Error('AUTH_STATE_INVALID');
    }
    clearPkceCookies(response, transactionCookie);
    return redirectWithCookies(customerRedirectUrl(next, request.url), response);
  } catch (error) {
    const mapped = authErrorResponse(error);
    clearPkceCookies(response, transactionCookie);
    return redirectWithCookies(
      customerRedirectUrl(`/login?error=${encodeURIComponent(mapped.code)}`, request.url),
      response,
    );
  }
}
