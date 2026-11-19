import type {
  AnnouncementStatus,
  AnnouncementKind,
  AnnouncementPlacement,
} from '@sumistore/contracts';
import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
import { hasOnlyQueryKeys, uuidPattern } from './admin-bff-read-query';

export async function dispatchContentRead(input: AdminBffContext): Promise<NextResponse | null> {
  const { request, path, key, requestId, client, errorResponse, successResponse } = input;
  if (!['discount-codes', 'announcements'].includes(path[0])) return null;
  const searchParams = request.nextUrl.searchParams;
  const queryKeys: Record<string, readonly string[]> = {
    'discount-codes': ['page', 'limit', 'visibility', 'active'],
    announcements: ['page', 'limit', 'status', 'kind', 'placement', 'search'],
  };
  if (!hasOnlyQueryKeys(searchParams, queryKeys[key] ?? []))
    return errorResponse(400, 'INVALID_QUERY', requestId);
  if (key === 'discount-codes') {
    if (searchParams.has('active') && !['true', 'false'].includes(searchParams.get('active')!))
      return errorResponse(400, 'INVALID_QUERY', requestId);
    return successResponse(
      await client.listDiscountCodes({
        page: searchParams.has('page') ? Number(searchParams.get('page')) : undefined,
        limit: searchParams.has('limit') ? Number(searchParams.get('limit')) : undefined,
        visibility: (searchParams.get('visibility') || undefined) as
          'PUBLIC' | 'PRIVATE' | undefined,
        active: (searchParams.get('active') || undefined) as 'true' | 'false' | undefined,
      }),
      requestId,
    );
  }
  if (path[0] === 'discount-codes' && path.length === 2) {
    if (!uuidPattern.test(path[1])) return errorResponse(400, 'INVALID_ID', requestId);
    return successResponse(await client.getDiscountCode(path[1]), requestId);
  }
  if (key === 'announcements') {
    return successResponse(
      await client.listAnnouncements({
        page: searchParams.get('page') ? Number(searchParams.get('page')) : undefined,
        limit: searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined,
        status: (searchParams.get('status') as AnnouncementStatus | undefined) || undefined,
        kind: (searchParams.get('kind') as AnnouncementKind | undefined) || undefined,
        placement:
          (searchParams.get('placement') as AnnouncementPlacement | undefined) || undefined,
        search: searchParams.get('search') || undefined,
      }),
      requestId,
    );
  }
  if (path[0] === 'announcements' && path.length === 2) {
    if (!uuidPattern.test(path[1])) return errorResponse(400, 'INVALID_ANNOUNCEMENT_ID', requestId);
    return successResponse(await client.getAnnouncement(path[1]), requestId);
  }

  return null;
}
