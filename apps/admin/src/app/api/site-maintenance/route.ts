import { NextResponse } from 'next/server';
import { getPublicWebsiteMaintenance } from '@/lib/server/site-maintenance';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  const data = await getPublicWebsiteMaintenance({ bypassCache: true });
  return NextResponse.json(
    { data },
    {
      status: 200,
      headers: {
        'cache-control': 'no-store',
      },
    },
  );
}
