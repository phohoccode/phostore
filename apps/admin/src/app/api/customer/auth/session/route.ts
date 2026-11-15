import { NextRequest, NextResponse } from 'next/server';
import { authErrorResponse, getCustomerSession } from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  try {
    const session = await getCustomerSession(request);
    return NextResponse.json({
      data: session
        ? {
            authenticated: true,
            customerId: session.customerId,
            email: session.email,
            csrfToken: session.csrfToken,
            linkedProviders: session.linkedProviders,
            hasPassword: session.hasPassword,
          }
        : { authenticated: false },
    });
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json(
      { error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }
}
