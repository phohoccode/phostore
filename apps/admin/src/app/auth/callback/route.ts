import { NextRequest, NextResponse } from 'next/server';
import { authErrorResponse, completeRecovery, completeSignup, completeTelegramLogin, getCustomerSession, TELEGRAM_PKCE_COOKIE } from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/login?error=AUTH_CALLBACK_INVALID', request.url));
  try {
    if (request.nextUrl.searchParams.get('error')) throw new Error('AUTH_STATE_INVALID');
    const state = request.nextUrl.searchParams.get('state') || '';
    const code = request.nextUrl.searchParams.get('code') || '';
    const provider = request.nextUrl.searchParams.get('provider') || request.nextUrl.searchParams.get('type');
    let next: string;
    if (provider === 'recovery') next = await completeRecovery(state, code, response);
    else if (provider === 'signup') next = await completeSignup(state, code, response);
    else if (!provider || provider === 'telegram' || provider === 'custom:telegram') {
      const linkSession = request.nextUrl.searchParams.get('mode') === 'link' ? await getCustomerSession(request) : null;
      if (request.nextUrl.searchParams.get('mode') === 'link' && !linkSession) throw new Error('SESSION_EXPIRED');
      next = await completeTelegramLogin(code, request.cookies.get(TELEGRAM_PKCE_COOKIE)?.value || null, response, request.nextUrl.searchParams.get('next') || '/account', linkSession?.customerId);
    } else {
      throw new Error('AUTH_STATE_INVALID');
    }
    return NextResponse.redirect(new URL(next, request.url), { headers: response.headers });
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(mapped.code)}`, request.url));
  }
}
