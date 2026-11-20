import { assertCustomerAuthOrigin } from '@/lib/server/customer-auth-request';
import { NextRequest, NextResponse } from 'next/server';
import {
  assertCustomerCsrf,
  authErrorResponse,
  createTelegramBotLink,
  enforceCustomerRateLimit,
} from '@/lib/server/customer-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    assertCustomerAuthOrigin(request);
    await enforceCustomerRateLimit(request, 'telegram-link');
    assertCustomerCsrf(request);
    const link = await createTelegramBotLink(request);
    return NextResponse.json(
      {
        data: {
          botStartPayload: `link_${link.token}`,
          expiresAt: link.expiresAt,
          botUsername: link.botUsername,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json(
      { error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }
}
