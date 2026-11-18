import { z } from 'zod';
import type { Pool } from 'pg';
import {
  ANNOUNCEMENT_KINDS,
  ANNOUNCEMENT_PLACEMENTS,
  type AdminAnnouncementDto,
  type AnnouncementDto,
  type AnnouncementInput,
  type AnnouncementPage,
  type AnnouncementPatch,
} from '@sumistore/contracts';

const uuid = z.string().uuid();
const iso = z.string().datetime({ offset: true });
const ctaUrl = z
  .string()
  .regex(/^\/(?!\/)/)
  .refine((v) => !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(v), 'invalid CTA URL');
const plainText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !/<\/?[A-Za-z][^>]*>/i.test(v), 'HTML is not allowed');
const announcementBaseSchema = z.object({
  title: plainText(160),
  body: plainText(10000),
  kind: z.enum(ANNOUNCEMENT_KINDS),
  placements: z.array(z.enum(ANNOUNCEMENT_PLACEMENTS)).min(1).max(3),
  priority: z.number().int().min(-1000).max(1000).optional().default(0),
  startsAt: iso.optional(),
  endsAt: iso.nullable().optional(),
  ctaLabel: z.string().trim().min(1).max(80).nullable().optional(),
  ctaUrl: ctaUrl.nullable().optional(),
});
export const announcementInputSchema = announcementBaseSchema.superRefine((v, ctx) => {
  if (new Set(v.placements).size !== v.placements.length)
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['placements'],
      message: 'duplicate placement',
    });
  if ((v.ctaLabel == null) !== (v.ctaUrl == null))
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['ctaUrl'],
      message: 'CTA label and URL must be provided together',
    });
  if (v.startsAt && v.endsAt && Date.parse(v.endsAt) <= Date.parse(v.startsAt))
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endsAt'],
      message: 'endsAt must be after startsAt',
    });
});
export const announcementPatchSchema = announcementBaseSchema
  .partial()
  .extend({ revision: z.number().int().positive() })
  .superRefine((v, ctx) => {
    if (
      (v.ctaLabel == null) !== (v.ctaUrl == null) &&
      (v.ctaLabel !== undefined || v.ctaUrl !== undefined)
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ctaUrl'],
        message: 'CTA label and URL must be provided together',
      });
    if (v.startsAt && v.endsAt && Date.parse(v.endsAt) <= Date.parse(v.startsAt))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'endsAt must be after startsAt',
      });
  });

type Row = Record<string, unknown>;
function date(value: unknown): string {
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) throw new Error('INVALID_TIMESTAMP');
  return d.toISOString();
}
function mapPublic(row: Row): AnnouncementDto {
  return {
    id: String(row.id),
    title: String(row.title),
    body: String(row.body),
    kind: row.kind as AnnouncementDto['kind'],
    placements: (row.placements as string[]).slice() as AnnouncementDto['placements'],
    priority: Number(row.priority),
    startsAt: date(row.starts_at),
    endsAt: row.ends_at ? date(row.ends_at) : null,
    ctaLabel: row.cta_label == null ? null : String(row.cta_label),
    ctaUrl: row.cta_url == null ? null : String(row.cta_url),
    revision: Number(row.revision),
    createdAt: date(row.created_at),
    publishedAt: row.published_at ? date(row.published_at) : null,
  };
}
function mapAdmin(row: Row): AdminAnnouncementDto {
  return {
    ...mapPublic(row),
    status: row.status as AdminAnnouncementDto['status'],
    computedState: row.computed_state as AdminAnnouncementDto['computedState'],
    updatedAt: date(row.updated_at),
    createdBy: row.created_by ? String(row.created_by) : null,
    updatedBy: row.updated_by ? String(row.updated_by) : null,
  };
}
const adminSelect = `SELECT a.*, CASE WHEN a.status='DRAFT' THEN 'DRAFT' WHEN a.status='ARCHIVED' THEN 'ARCHIVED' WHEN a.starts_at>now() THEN 'SCHEDULED' WHEN a.ends_at IS NOT NULL AND a.ends_at<=now() THEN 'EXPIRED' ELSE 'ACTIVE' END AS computed_state FROM announcements a`;
const publicFields = `id,title,body,kind,placements,priority,starts_at,ends_at,cta_label,cta_url,revision,created_at,published_at`;

export class AnnouncementService {
  constructor(private readonly pool: Pick<Pool, 'query' | 'connect'>) {}
  async listPublic(
    input: {
      placement?: string | undefined;
      limit?: number | undefined;
      cursor?: string | undefined;
    } = {},
  ): Promise<{ items: AnnouncementDto[]; nextCursor: string | null; serverTime: string }> {
    const limit = Math.min(Math.max(input.limit ?? 25, 1), 100);
    if (
      input.placement &&
      !ANNOUNCEMENT_PLACEMENTS.some((placement) => placement === input.placement)
    )
      throw new Error('INVALID_PLACEMENT');
    let cursor: { priority: number; publishedAt: string; startsAt: string; id: string } | null =
      null;
    if (input.cursor) {
      try {
        const parsed = JSON.parse(Buffer.from(input.cursor, 'base64url').toString('utf8'));
        if (
          !Number.isInteger(parsed.priority) ||
          typeof parsed.publishedAt !== 'string' ||
          typeof parsed.startsAt !== 'string' ||
          !uuid.safeParse(parsed.id).success
        )
          throw new Error();
        cursor = parsed;
      } catch {
        throw new Error('INVALID_CURSOR');
      }
    }
    const values: unknown[] = [];
    const predicates = [
      `status='PUBLISHED'`,
      `starts_at<=now()`,
      `(ends_at IS NULL OR ends_at>now())`,
    ];
    if (input.placement) {
      values.push(input.placement);
      predicates.push(`$${values.length}=ANY(placements)`);
    }
    if (cursor) {
      values.push(cursor.priority, cursor.publishedAt, cursor.startsAt, cursor.id);
      const n = values.length - 3;
      predicates.push(
        `(priority,published_at,starts_at,id) < ($${n},$${n + 1}::timestamptz,$${n + 2}::timestamptz,$${n + 3}::uuid)`,
      );
    }
    values.push(limit + 1);
    const rows = (
      await this.pool.query(
        `SELECT ${publicFields} FROM announcements WHERE ${predicates.join(' AND ')} ORDER BY priority DESC,published_at DESC NULLS LAST,starts_at DESC,id DESC LIMIT $${values.length}`,
        values,
      )
    ).rows;
    const more = rows.length > limit;
    const items = rows.slice(0, limit).map(mapPublic);
    const last = items.at(-1);
    const nextCursor =
      more && last
        ? Buffer.from(
            JSON.stringify({
              priority: last.priority,
              publishedAt: last.publishedAt ?? last.startsAt,
              startsAt: last.startsAt,
              id: last.id,
            }),
          ).toString('base64url')
        : null;
    return { items, nextCursor, serverTime: new Date().toISOString() };
  }
  async listAdmin(
    input: {
      page?: number | undefined;
      limit?: number | undefined;
      status?: string | undefined;
      kind?: string | undefined;
      placement?: string | undefined;
      search?: string | undefined;
    } = {},
  ): Promise<AnnouncementPage> {
    const page = Math.min(Math.max(input.page ?? 1, 1), 100000);
    const limit = Math.min(Math.max(input.limit ?? 25, 1), 100);
    const values: unknown[] = [];
    const where: string[] = [];
    for (const [column, value] of [
      ['status', input.status],
      ['kind', input.kind],
    ] as const)
      if (value) {
        values.push(value);
        where.push(`${column}=$${values.length}`);
      }
    if (input.placement) {
      values.push(input.placement);
      where.push(`$${values.length}=ANY(placements)`);
    }
    if (input.search) {
      values.push(`%${input.search}%`);
      where.push(`(title ILIKE $${values.length} OR body ILIKE $${values.length})`);
    }
    const filter = where.length ? ` WHERE ${where.join(' AND ')}` : '';
    const count =
      (await this.pool.query(`SELECT count(*)::int AS total FROM announcements${filter}`, values))
        .rows[0]?.total ?? 0;
    values.push(limit, (page - 1) * limit);
    const rows = (
      await this.pool.query(
        `${adminSelect}${filter} ORDER BY updated_at DESC,id DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      )
    ).rows;
    return { items: rows.map(mapAdmin), page, limit, total: Number(count) };
  }
  async getAdmin(id: string): Promise<AdminAnnouncementDto | null> {
    const row = (await this.pool.query(`${adminSelect} WHERE a.id=$1`, [id])).rows[0];
    return row ? mapAdmin(row) : null;
  }
  async create(input: AnnouncementInput, subject: string): Promise<AdminAnnouncementDto> {
    const parsed = announcementInputSchema.parse(input);
    const actor = await this.actor(subject);
    const row = (
      await this.pool.query(
        `INSERT INTO announcements(title,body,kind,placements,priority,starts_at,ends_at,cta_label,cta_url,created_by,updated_by) VALUES($1,$2,$3,$4,$5,COALESCE($6::timestamptz,now()),$7,$8,$9,$10,$10) RETURNING id`,
        [
          parsed.title,
          parsed.body,
          parsed.kind,
          parsed.placements,
          parsed.priority,
          parsed.startsAt ?? null,
          parsed.endsAt ?? null,
          parsed.ctaLabel ?? null,
          parsed.ctaUrl ?? null,
          actor,
        ],
      )
    ).rows[0];
    return (await this.getAdmin(String(row.id)))!;
  }
  async patch(
    id: string,
    input: AnnouncementPatch,
    subject: string,
  ): Promise<AdminAnnouncementDto> {
    const parsed = announcementPatchSchema.parse(input);
    const actor = await this.actor(subject);
    const current = await this.getAdmin(id);
    if (!current) throw new Error('ANNOUNCEMENT_NOT_FOUND');
    if (current.revision !== parsed.revision) throw new Error('ANNOUNCEMENT_CONFLICT');
    const next = { ...current, ...parsed };
    const checked = announcementInputSchema.parse({
      title: next.title,
      body: next.body,
      kind: next.kind,
      placements: next.placements,
      priority: next.priority,
      startsAt: next.startsAt,
      endsAt: next.endsAt,
      ctaLabel: next.ctaLabel,
      ctaUrl: next.ctaUrl,
    });
    const result = await this.pool.query(
      `UPDATE announcements SET title=$1,body=$2,kind=$3,placements=$4,priority=$5,starts_at=$6,ends_at=$7,cta_label=$8,cta_url=$9,updated_by=$10,updated_at=now(),revision=revision+1 WHERE id=$11 AND revision=$12 RETURNING id`,
      [
        checked.title,
        checked.body,
        checked.kind,
        checked.placements,
        checked.priority,
        checked.startsAt ?? current.startsAt,
        checked.endsAt ?? null,
        checked.ctaLabel ?? null,
        checked.ctaUrl ?? null,
        actor,
        id,
        parsed.revision,
      ],
    );
    if (!result.rows[0]) throw new Error('ANNOUNCEMENT_CONFLICT');
    return (await this.getAdmin(id))!;
  }
  async publish(id: string, subject: string): Promise<AdminAnnouncementDto> {
    const actor = await this.actor(subject);
    const result = await this.pool.query(
      `UPDATE announcements SET status='PUBLISHED',published_at=COALESCE(published_at,now()),updated_by=$2,updated_at=now() WHERE id=$1 AND status<>'ARCHIVED' RETURNING id`,
      [id, actor],
    );
    if (!result.rows[0]) throw new Error('ANNOUNCEMENT_NOT_FOUND');
    return (await this.getAdmin(id))!;
  }
  async archive(id: string, subject: string): Promise<AdminAnnouncementDto> {
    const actor = await this.actor(subject);
    const result = await this.pool.query(
      `UPDATE announcements SET status='ARCHIVED',updated_by=$2,updated_at=now() WHERE id=$1 RETURNING id`,
      [id, actor],
    );
    if (!result.rows[0]) throw new Error('ANNOUNCEMENT_NOT_FOUND');
    return (await this.getAdmin(id))!;
  }
  private async actor(subject: string): Promise<string> {
    const row = (
      await this.pool.query(
        "SELECT id FROM admin_users WHERE auth_subject=$1 AND active=true AND role IN ('OWNER','ADMIN')",
        [subject],
      )
    ).rows[0];
    if (!row) throw new Error('ADMIN_FORBIDDEN');
    return String(row.id);
  }
}
