import { NextRequest } from 'next/server';
import { customerDetail } from '@/lib/server/customer-orders';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: NextRequest, { params }: { params: { publicCode: string } }) { return customerDetail(request, params.publicCode); }
