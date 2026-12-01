import { readCustomerAuthJson } from '@/lib/server/customer-auth-request';
import { NextRequest, NextResponse } from 'next/server';
import {
  assertCustomerCsrf,
  authErrorResponse,
  enforceCustomerRateLimit,
  resetPasswordForSession,
} from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    assertCustomerCsrf(request);
    const body = await readCustomerAuthJson(request);
    await enforceCustomerRateLimit(request, 'reset-password');
    if (
      typeof body?.password !== 'string' ||
      body.password.length < 8 ||
      body.password.length > 128
    )
      throw new Error('AUTH_INPUT_INVALID');
    const response = NextResponse.json({ data: { success: true } });
    await resetPasswordForSession(request, body.password, response);
    return response;
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json(
      { error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }
}
