import type { NextResponse } from 'next/server';
import type { AdminBffMutationContext } from './admin-bff-context';
import { readAdminJson } from './admin-bff-json';

export async function dispatchBotMutation(
  ctx: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const { request, key, requestId, client, errorResponse, successResponse } = ctx;
  const method = request.method;
  if (method === 'PATCH' && key === 'bot-content') {
    if (!(request.headers.get('content-type') || '').includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    return successResponse(await client.updateBotContent(await readAdminJson(request)), requestId);
  }
  if (method === 'POST') {
    if (['bot-content/reset', 'bot-content/preview', 'bot-commands/sync'].includes(key)) {
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await readAdminJson(request);
      const data =
        key === 'bot-content/reset'
          ? await client.resetBotContent(body)
          : key === 'bot-content/preview'
            ? await client.previewBotContent(body)
            : await client.syncBotCommands(body);
      return successResponse(data, requestId);
    }
  }
  return null;
}
