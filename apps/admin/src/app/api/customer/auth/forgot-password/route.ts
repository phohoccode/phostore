import { readCustomerAuthJson } from '@/lib/server/customer-auth-request';
import { customerRedirectUrl } from '@/lib/server/customer-web-url';
import { NextRequest, NextResponse } from 'next/server';
import {
  authErrorResponse,
  enforceCustomerRateLimit,
  requestPasswordReset,
} from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const body = await readCustomerAuthJson(request);
    await enforceCustomerRateLimit(request, 'forgot-password');
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('AUTH_INPUT_INVALID');
    await requestPasswordReset(
      email,
      customerRedirectUrl('/auth/callback', request.url).toString(),
    );
    return NextResponse.json({ data: { accepted: true } });
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json(
      { error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }
}
