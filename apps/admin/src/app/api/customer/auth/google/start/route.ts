import { NextRequest, NextResponse } from 'next/server';
import {
  authErrorResponse,
  beginGoogleLogin,
  bindCustomerOAuthStart,
  enforceCustomerRateLimit,
  safeCustomerRedirect,
} from '@/lib/server/customer-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    await enforceCustomerRateLimit(request, 'google-start');
    const next = safeCustomerRedirect(request.nextUrl.searchParams.get('next') || '/account');
    const { url, verifier } = await beginGoogleLogin(next);
    if (request.nextUrl.searchParams.get('probe') === '1') {
      return NextResponse.json(
        { data: { available: true } },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const bound = await bindCustomerOAuthStart(request, { url, verifier }, 'GOOGLE', next);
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
