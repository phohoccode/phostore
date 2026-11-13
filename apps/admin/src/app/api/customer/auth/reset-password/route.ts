import { NextRequest, NextResponse } from 'next/server';
import { assertCustomerCsrf, authErrorResponse, resetPasswordForSession } from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) { try { assertCustomerCsrf(request); const body = await request.json(); if (typeof body?.password !== 'string' || body.password.length < 8 || body.password.length > 128) throw new Error('AUTH_INPUT_INVALID'); await resetPasswordForSession(request, body.password); return NextResponse.json({ data: { success: true } }); } catch (error) { const mapped = authErrorResponse(error); return NextResponse.json({ error: { code: mapped.code, message: mapped.message } }, { status: mapped.status }); } }
