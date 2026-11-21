import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { DatabaseService } from '../../common/database/database.service.js';

const auditQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    action: z.string().trim().max(100).optional(),
    aggregate: z.string().trim().max(100).optional(),
    actor: z.string().trim().max(200).optional(),
  })
  .strict()
  .refine((value) => (value.page - 1) * value.limit <= 10000);

const privateKey = /token|secret|password|cipher|nonce|auth|credential|api[_-]?key|payload/i;
function safeMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !privateKey.test(key))
      .map(([key, item]) => [
        key,
        typeof item === 'string' && item.length > 500 ? item.slice(0, 500) : item,
      ]),
  );
}

@Injectable()
export class AdminAuditService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  list(input: unknown, subject: string) {
    const parsed = auditQuery.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const query = parsed.data;
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const result = await reader.query<{ total: number; items: Record<string, unknown>[] }>(
        `WITH filtered AS NOT MATERIALIZED (
          SELECT id,action,aggregate_type,aggregate_id,actor_subject,metadata,created_at
          FROM audit_logs
          WHERE ($1::text IS NULL OR action=$1)
            AND ($2::text IS NULL OR aggregate_type=$2)
            AND ($3::text IS NULL OR actor_subject=$3)
        ), page AS (
          SELECT * FROM filtered ORDER BY created_at DESC,id DESC LIMIT $4 OFFSET $5
        )
        SELECT (SELECT count(*)::int FROM filtered) AS total,
          COALESCE((SELECT json_agg(page ORDER BY created_at DESC,id DESC) FROM page),'[]'::json) AS items`,
        [
          query.action ?? null,
          query.aggregate ?? null,
          query.actor ?? null,
          query.limit,
          (query.page - 1) * query.limit,
        ],
      );
      const row = result.rows[0]!;
      return {
        items: row.items.map((item) => ({
          id: item.id,
          action: item.action,
          aggregateType: item.aggregate_type,
          aggregateId: item.aggregate_id,
          actorSubject: item.actor_subject,
          metadata: safeMetadata(item.metadata),
          createdAt: new Date(String(item.created_at)).toISOString(),
        })),
        page: query.page,
        limit: query.limit,
        total: row.total,
      };
    });
  }
}
