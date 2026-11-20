import type { NextRequest } from 'next/server';
import '@/lib/server/workspace-env';
import { handleAdminRequest } from '@/lib/server/admin-bff-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RouteContext = { params: Promise<{ path: string[] }> };
const handle = async (request: NextRequest, { params }: RouteContext) =>
  handleAdminRequest(request, (await params).path);
export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
