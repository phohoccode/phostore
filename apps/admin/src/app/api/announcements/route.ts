import { proxyPublicAnnouncements } from '@/lib/server/announcements-api';
import { NextRequest } from 'next/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export function GET(request: NextRequest) {
  return proxyPublicAnnouncements(request);
}
