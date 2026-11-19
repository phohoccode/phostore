import type { NextResponse } from 'next/server';
import type { AdminBffMutationContext } from './admin-bff-context';
import { readAdminJson } from './admin-bff-json';
import { uuidPattern } from './admin-bff-validation';

export async function dispatchAnnouncementMutation(
  ctx: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const { request, path, requestId, client, errorResponse, successResponse } = ctx;
  const method = request.method;
  if (method === 'PATCH' && path[0] === 'announcements' && path.length === 2) {
    if (!uuidPattern.test(path[1]!))
      return errorResponse(400, 'INVALID_ANNOUNCEMENT_ID', requestId);
    if (!(request.headers.get('content-type') || '').includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    const body = await readAdminJson(request);
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return errorResponse(400, 'INVALID_BODY', requestId);
    return successResponse(await client.updateAnnouncement(path[1]!, body), requestId);
  }
  if (method === 'POST') {
    if (path[0] === 'announcements' && path.length === 1) {
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await readAdminJson(request);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(await client.createAnnouncement(body as any), requestId);
    }
    if (
      path[0] === 'announcements' &&
      path.length === 3 &&
      ['publish', 'archive'].includes(path[2]!)
    ) {
      if (!uuidPattern.test(path[1]!))
        return errorResponse(400, 'INVALID_ANNOUNCEMENT_ID', requestId);
      const body = await readAdminJson(request);
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length)
        return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(
        path[2] === 'publish'
          ? await client.publishAnnouncement(path[1]!)
          : await client.archiveAnnouncement(path[1]!),
        requestId,
      );
    }
  }
  return null;
}
