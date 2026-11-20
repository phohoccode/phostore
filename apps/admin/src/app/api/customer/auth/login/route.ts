import { readCustomerAuthJson } from '@/lib/server/customer-auth-request';
import { NextRequest, NextResponse } from 'next/server';
import {
  authErrorResponse,
  createCustomerSession,
  enforceCustomerRateLimit,
  loginCustomer,
  safeCustomerRedirect,
  validateCredentials,
} from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const body = await readCustomerAuthJson(request);
    await enforceCustomerRateLimit(request, 'login');
    const input = validateCredentials(body?.email, body?.password);
    const auth = await loginCustomer(input.email, input.password);
    const response = NextResponse.json({
      data: {
        authenticated: true,
        next: safeCustomerRedirect(typeof body?.next === 'string' ? body.next : null),
      },
    });
    await createCustomerSession(response, auth, null, undefined, true);
    return response;
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json(
      { error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }
}
