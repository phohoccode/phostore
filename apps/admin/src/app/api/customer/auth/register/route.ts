import { readCustomerAuthJson } from '@/lib/server/customer-auth-request';
import { customerRedirectUrl } from '@/lib/server/customer-web-url';
import { NextRequest, NextResponse } from 'next/server';
import {
  authErrorResponse,
  createCustomerSession,
  enforceCustomerRateLimit,
  registerCustomer,
  validateCredentials,
} from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const body = await readCustomerAuthJson(request);
    await enforceCustomerRateLimit(request, 'register');
    const input = validateCredentials(body?.email, body?.password);
    const result = await registerCustomer(
      input.email,
      input.password,
      customerRedirectUrl('/auth/callback', request.url).toString(),
    );
    const response = NextResponse.json(
      {
        data: {
          pendingVerification: result.pendingVerification,
          authenticated: Boolean(result.session),
        },
      },
      { status: result.session ? 201 : 202 },
    );
    if (result.session)
      await createCustomerSession(response, result.session, null, undefined, true);
    return response;
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json(
      { error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }
}
