import { assertCustomerAuthOrigin } from '@/lib/server/customer-auth-request';
import { NextRequest, NextResponse } from 'next/server';
import {
  assertCustomerCsrf,
  authErrorResponse,
  revokeCustomerSession,
} from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    assertCustomerAuthOrigin(request);
    assertCustomerCsrf(request);
    const response = NextResponse.json({ data: { success: true } });
    await revokeCustomerSession(request, response);
    return response;
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json(
      { error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }
}
