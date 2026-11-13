import { NextRequest, NextResponse } from 'next/server';
import { assertBotLinkProof, authErrorResponse, confirmTelegramBotLink, enforceCustomerRateLimit } from '@/lib/server/customer-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    await enforceCustomerRateLimit(request, 'telegram-link-confirm');
    const body = await request.json();
    assertBotLinkProof(request, body?.token, body?.telegramUserId);
    await confirmTelegramBotLink(body.token, body.telegramUserId);
    return NextResponse.json({ data: { linked: true } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const mapped = authErrorResponse(error);
    return NextResponse.json({ error: { code: mapped.code, message: mapped.message } }, { status: mapped.status });
  }
}
