import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  announcementInputSchema,
  announcementPatchSchema,
  AnnouncementService,
} from './announcements.js';
import type { AnnouncementInput, AnnouncementPatch } from '@sumistore/contracts';
const id = z.object({ id: z.string().uuid() });
const list = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
    kind: z.enum(['INFO', 'PROMOTION', 'MAINTENANCE', 'IMPORTANT']).optional(),
    placement: z.enum(['BAR', 'CENTER', 'MODAL']).optional(),
    search: z.string().trim().max(200).optional(),
  })
  .strict();
export function registerPublicAnnouncementRoutes(
  app: FastifyInstance,
  service: AnnouncementService,
) {
  app.get('/public/announcements', async (request, reply) => {
    const q = z
      .object({
        placement: z.enum(['BAR', 'CENTER', 'MODAL']).optional(),
        limit: z.coerce.number().int().min(1).max(100).optional(),
        cursor: z.string().max(1024).optional(),
      })
      .strict()
      .safeParse(request.query);
    if (!q.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    try {
      return { data: await service.listPublic(q.data), requestId: request.id };
    } catch (e) {
      return reply.code(400).send({
        error: { code: e instanceof Error ? e.message : 'INVALID_QUERY' },
        requestId: request.id,
      });
    }
  });
}
export function registerAdminAnnouncementRoutes(
  admin: FastifyInstance,
  service: AnnouncementService,
) {
  admin.get('/announcements', async (request, reply) => {
    const q = list.safeParse(request.query);
    if (!q.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    return { data: await service.listAdmin(q.data), requestId: request.id };
  });
  admin.get('/announcements/:id', async (request, reply) => {
    const p = id.safeParse(request.params);
    if (!p.success)
      return reply.code(400).send({ error: { code: 'INVALID_ID' }, requestId: request.id });
    const result = await service.getAdmin(p.data.id);
    return result
      ? { data: result, requestId: request.id }
      : reply.code(404).send({ error: { code: 'ANNOUNCEMENT_NOT_FOUND' }, requestId: request.id });
  });
  admin.post('/announcements', async (request, reply) => {
    const parsed = announcementInputSchema.safeParse(request.body);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: { code: 'INVALID_ANNOUNCEMENT' }, requestId: request.id });
    try {
      return {
        data: await service.create(
          parsed.data as AnnouncementInput,
          request.adminIdentity!.subject,
        ),
        requestId: request.id,
      };
    } catch (e) {
      return reply.code(e instanceof Error && e.message === 'ADMIN_FORBIDDEN' ? 403 : 503).send({
        error: { code: e instanceof Error ? e.message : 'ANNOUNCEMENT_WRITE_FAILED' },
        requestId: request.id,
      });
    }
  });
  admin.patch('/announcements/:id', async (request, reply) => {
    const p = id.safeParse(request.params);
    const parsed = announcementPatchSchema.safeParse(request.body);
    if (!p.success || !parsed.success)
      return reply
        .code(400)
        .send({ error: { code: 'INVALID_ANNOUNCEMENT' }, requestId: request.id });
    try {
      return {
        data: await service.patch(
          p.data.id,
          parsed.data as AnnouncementPatch,
          request.adminIdentity!.subject,
        ),
        requestId: request.id,
      };
    } catch (e) {
      const code = e instanceof Error ? e.message : 'ANNOUNCEMENT_WRITE_FAILED';
      return reply
        .code(
          code === 'ANNOUNCEMENT_CONFLICT' ? 409 : code === 'ANNOUNCEMENT_NOT_FOUND' ? 404 : 400,
        )
        .send({ error: { code }, requestId: request.id });
    }
  });
  for (const action of ['publish', 'archive'] as const)
    admin.post(`/announcements/:id/${action}`, async (request, reply) => {
      const p = id.safeParse(request.params);
      if (!p.success)
        return reply.code(400).send({ error: { code: 'INVALID_ID' }, requestId: request.id });
      try {
        const data =
          action === 'publish'
            ? await service.publish(p.data.id, request.adminIdentity!.subject)
            : await service.archive(p.data.id, request.adminIdentity!.subject);
        return { data, requestId: request.id };
      } catch (e) {
        const code = e instanceof Error ? e.message : 'ANNOUNCEMENT_WRITE_FAILED';
        return reply
          .code(code === 'ANNOUNCEMENT_NOT_FOUND' ? 404 : 503)
          .send({ error: { code }, requestId: request.id });
      }
    });
}
