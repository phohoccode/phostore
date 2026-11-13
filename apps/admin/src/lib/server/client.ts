import {
  createAdminServerClient,
  AdminServerClient,
  type AdminServerSession,
} from '@sumistore/admin-server';
import { requireSession } from './session';
import { NextRequest } from 'next/server';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN ||
  process.env.INTERNAL_API_BASE_URL ||
  'http://127.0.0.1:3001';

export async function getAuthenticatedServerClient(
  request: NextRequest | Request,
  requestId?: string,
): Promise<{
  client: AdminServerClient;
  session: AdminServerSession;
}> {
  const session = await requireSession(request);
  const client = createAdminServerClient({
    apiOrigin: API_ORIGIN,
    session: {
      getAccessToken: async () => session.accessToken,
    },
    requestId,
    timeoutMs: 5000,
  });
  return { client, session };
}

