import { NextRequest, NextResponse } from 'next/server';
import { authErrorResponse, completeRecovery, completeSignup, completeTelegramLogin } from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/login?error=AUTH_CALLBACK_INVALID', request.url));
  try {
    const state = request.nextUrl.searchParams.get('state') || '';
    const code = request.nextUrl.searchParams.get('code') || '';
    const provider = request.nextUrl.searchParams.get('provider') || request.nextUrl.searchParams.get('type');
    let next: string;
    if (provider === 'recovery') next = await completeRecovery(state, code, response);
    else if (provider === 'signup') next = await completeSignup(state, code, response);
    else if (!provider || provider === 'telegram' || provider === 'custom:telegram') {
      next = await completeTelegramLogin(state, code, response);
    } else {
      throw new Error('AUTH_STATE_INVALID');
    }
    return NextResponse.redirect(new URL(next, request.url), { headers: response.headers });
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(mapped.code)}`, request.url));
  }
}
