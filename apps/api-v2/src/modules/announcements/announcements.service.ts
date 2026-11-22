import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { requireOwner } from '../../common/database/admin-mutation.js';

const kinds = ['INFO', 'PROMOTION', 'MAINTENANCE', 'IMPORTANT'] as const;
const placements = ['BAR', 'CENTER', 'MODAL'] as const;
const id = z.string().uuid();
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !/<\/?[A-Za-z][^>]*>/i.test(v));
const url = z
  .string()
  .regex(/^\/(?!\/)/)
  .refine(
    (value) =>
      !value.includes('\\') &&
      ![...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127),
  );
const fields = z
  .object({
    title: text(160),
    body: text(10000),
    kind: z.enum(kinds),
    placements: z.array(z.enum(placements)).min(1).max(3),
    priority: z.number().int().min(-1000).max(1000).optional(),
    startsAt: z.string().datetime({ offset: true }).optional(),
    endsAt: z.string().datetime({ offset: true }).nullable().optional(),
    ctaLabel: text(80).nullable().optional(),
    ctaUrl: url.nullable().optional(),
  })
  .strict();
const input = fields.superRefine((v, ctx) => {
  if (new Set(v.placements).size !== v.placements.length)
    ctx.addIssue({ code: 'custom', path: ['placements'], message: 'duplicate placement' });
  if ((v.ctaLabel == null) !== (v.ctaUrl == null))
    ctx.addIssue({ code: 'custom', path: ['ctaUrl'], message: 'CTA pair required' });
  if (v.startsAt && v.endsAt && Date.parse(v.endsAt) <= Date.parse(v.startsAt))
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'invalid dates' });
});
const patch = fields.partial().extend({ revision: z.number().int().positive() }).strict();
const cursorSchema = z
  .object({
    priority: z.number().int().min(-1000).max(1000),
    publishedAt: z.string().datetime({ offset: true }).nullable(),
    startsAt: z.string().datetime({ offset: true }),
    id,
  })
  .strict();

function iso(value: unknown) {
  const d = new Date(String(value));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}
type AnnouncementRow = Record<string, unknown>;
function dto(row: AnnouncementRow, admin = false) {
  const value = {
    id: String(row.id),
    title: String(row.title),
    body: String(row.body),
    kind: row.kind,
    placements: Array.isArray(row.placements) ? row.placements.map(String) : [],
    priority: Number(row.priority),
    startsAt: iso(row.starts_at),
    endsAt: row.ends_at ? iso(row.ends_at) : null,
    ctaLabel: row.cta_label ?? null,
    ctaUrl: row.cta_url ?? null,
    revision: Number(row.revision),
    createdAt: iso(row.created_at),
    publishedAt: row.published_at ? iso(row.published_at) : null,
  };
  return admin
    ? {
        ...value,
        status: row.status,
        computedState: row.computed_state,
        updatedAt: iso(row.updated_at),
        createdBy: row.created_by ?? null,
        updatedBy: row.updated_by ?? null,
      }
    : value;
}
const publicColumns =
  'id,title,body,kind,placements,priority,starts_at,ends_at,cta_label,cta_url,revision,created_at,published_at';
const adminSelect = `SELECT a.*,CASE WHEN a.status='DRAFT' THEN 'DRAFT' WHEN a.status='ARCHIVED' THEN 'ARCHIVED' WHEN a.starts_at>now() THEN 'SCHEDULED' WHEN a.ends_at IS NOT NULL AND a.ends_at<=now() THEN 'EXPIRED' ELSE 'ACTIVE' END AS computed_state FROM announcements a`;

@Injectable()
export class AnnouncementsService {
  constructor(
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(AdminWriteDatabaseService) private readonly writer: AdminWriteDatabaseService,
  ) {}
  publicList(query: unknown) {
    const parsed = z
      .object({
        placement: z.enum(placements).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(25),
        cursor: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,512}$/)
          .optional(),
      })
      .strict()
      .safeParse(query ?? {});
    if (!parsed.success) throw new BadRequestException('INVALID_QUERY');
    const q = parsed.data;
    let cursor: z.infer<typeof cursorSchema> | undefined;
    if (q.cursor) {
      try {
        cursor = cursorSchema.parse(
          JSON.parse(Buffer.from(q.cursor, 'base64url').toString('utf8')),
        );
      } catch {
        throw new BadRequestException('INVALID_CURSOR');
      }
    }
    return this.reader.read(async (db) => {
      const values: unknown[] = [q.placement ?? null];
      const where = [
        "status='PUBLISHED'",
        'starts_at<=now()',
        '(ends_at IS NULL OR ends_at>now())',
        '($1::text IS NULL OR $1=ANY(placements))',
      ];
      if (cursor) {
        values.push(cursor.priority, cursor.publishedAt, cursor.startsAt, cursor.id);
        where.push(
          "(priority,COALESCE(published_at,'-infinity'),starts_at,id) < ($2,COALESCE($3::timestamptz,'-infinity'),$4::timestamptz,$5::uuid)",
        );
      }
      values.push(q.limit + 1);
      const rows = (
        await db.query(
          `SELECT ${publicColumns},
          to_char(published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_published_at,
          to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_starts_at
         FROM announcements WHERE ${where.join(' AND ')}
         ORDER BY priority DESC,published_at DESC NULLS LAST,starts_at DESC,id DESC LIMIT $${values.length}`,
          values,
        )
      ).rows;
      const page = rows.slice(0, q.limit);
      const last = page.at(-1);
      const nextCursor =
        rows.length > q.limit && last
          ? Buffer.from(
              JSON.stringify({
                priority: last.priority,
                publishedAt: last.cursor_published_at,
                startsAt: last.cursor_starts_at,
                id: last.id,
              }),
            ).toString('base64url')
          : null;
      return {
        items: page.map((row) => dto(row)),
        nextCursor,
        serverTime: new Date().toISOString(),
      };
    });
  }
  adminList(query: unknown, subject: string) {
    const parsed = z
      .object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(25),
        status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
        kind: z.enum(kinds).optional(),
        placement: z.enum(placements).optional(),
        search: z.string().trim().max(200).optional(),
      })
      .strict()
      .safeParse(query ?? {});
    if (!parsed.success) throw new BadRequestException('INVALID_QUERY');
    const q = parsed.data;
    return this.reader.read(async (db) => {
      await requireMembership(db, subject);
      const values: unknown[] = [];
      const where: string[] = [];
      for (const [column, value] of [['status', q.status], ['kind', q.kind] as const])
        if (value) {
          values.push(value);
          where.push(`${column}=$${values.length}`);
        }
      if (q.search) {
        values.push(`%${q.search}%`);
        where.push(`(title ILIKE $${values.length} OR body ILIKE $${values.length})`);
      }
      if (q.placement) {
        values.push(q.placement);
        where.push(`$${values.length}=ANY(placements)`);
      }
      const filter = where.length ? ` WHERE ${where.join(' AND ')}` : '';
      const total = Number(
        (await db.query(`SELECT count(*)::int AS total FROM announcements${filter}`, values))
          .rows[0]?.total ?? 0,
      );
      values.push(q.limit, (q.page - 1) * q.limit);
      const rows = (
        await db.query(
          `${adminSelect}${filter} ORDER BY updated_at DESC,id DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
          values,
        )
      ).rows;
      return { items: rows.map((row) => dto(row, true)), page: q.page, limit: q.limit, total };
    });
  }
  detail(value: string, subject: string) {
    if (!id.safeParse(value).success) throw new BadRequestException('INVALID_ID');
    return this.reader.read(async (db) => {
      await requireMembership(db, subject);
      const row = (await db.query(`${adminSelect} WHERE a.id=$1`, [value])).rows[0];
      if (!row) throw new NotFoundException('ANNOUNCEMENT_NOT_FOUND');
      return dto(row, true);
    });
  }
  create(body: unknown, subject: string) {
    const parsed = input.safeParse(body);
    if (!parsed.success) throw new BadRequestException('INVALID_ANNOUNCEMENT');
    return this.writer.transaction(async (db) => {
      const actor = await requireOwner(db, subject);
      const v = parsed.data;
      if (!v.startsAt && v.endsAt && Date.parse(v.endsAt) <= Date.now())
        throw new BadRequestException('INVALID_ANNOUNCEMENT_DATES');
      const row = (
        await db.query<{ id: string }>(
          `INSERT INTO announcements(title,body,kind,placements,priority,starts_at,ends_at,cta_label,cta_url,created_by,updated_by)
         VALUES($1,$2,$3,$4,$5,COALESCE($6::timestamptz,now()),$7,$8,$9,$10,$10) RETURNING id`,
          [
            v.title,
            v.body,
            v.kind,
            v.placements,
            v.priority ?? 0,
            v.startsAt ?? null,
            v.endsAt ?? null,
            v.ctaLabel ?? null,
            v.ctaUrl ?? null,
            actor,
          ],
        )
      ).rows[0]!;
      await this.audit(db, actor, subject, 'ANNOUNCEMENT_CREATED', row.id);
      return this.readAdmin(db, row.id);
    });
  }

  update(value: string, body: unknown, subject: string) {
    if (!id.safeParse(value).success) throw new BadRequestException('INVALID_ID');
    const parsed = patch.safeParse(body);
    if (!parsed.success) throw new BadRequestException('INVALID_ANNOUNCEMENT');
    const { revision, ...edits } = parsed.data;
    return this.writer.transaction(async (db) => {
      const actor = await requireOwner(db, subject);
      const current = (await db.query(`${adminSelect} WHERE a.id=$1 FOR UPDATE`, [value])).rows[0];
      if (!current) throw new NotFoundException('ANNOUNCEMENT_NOT_FOUND');
      if (current.revision !== revision) throw new ConflictException('ANNOUNCEMENT_CONFLICT');
      const prior = dto(current);
      const checked = input.safeParse({
        title: prior.title,
        body: prior.body,
        kind: prior.kind,
        placements: prior.placements,
        priority: prior.priority,
        startsAt: prior.startsAt,
        endsAt: prior.endsAt,
        ctaLabel: prior.ctaLabel,
        ctaUrl: prior.ctaUrl,
        ...edits,
      });
      if (!checked.success) throw new BadRequestException('INVALID_ANNOUNCEMENT');
      const v = checked.data;
      const result = await db.query(
        `UPDATE announcements SET title=$1,body=$2,kind=$3,placements=$4,priority=$5,
           starts_at=CASE WHEN $6::timestamptz IS NULL THEN starts_at ELSE $6 END,
           ends_at=CASE WHEN $7::boolean THEN $8::timestamptz ELSE ends_at END,
           cta_label=$9,cta_url=$10,updated_by=$11,updated_at=now(),revision=revision+1
         WHERE id=$12 AND revision=$13 RETURNING id`,
        [
          v.title,
          v.body,
          v.kind,
          v.placements,
          v.priority,
          edits.startsAt ?? null,
          edits.endsAt !== undefined,
          edits.endsAt ?? null,
          v.ctaLabel ?? null,
          v.ctaUrl ?? null,
          actor,
          value,
          revision,
        ],
      );
      if (!result.rows[0]) throw new ConflictException('ANNOUNCEMENT_CONFLICT');
      await this.audit(db, actor, subject, 'ANNOUNCEMENT_UPDATED', value);
      return this.readAdmin(db, value);
    });
  }
  transition(value: string, action: 'PUBLISHED' | 'ARCHIVED', subject: string) {
    if (!id.safeParse(value).success) throw new BadRequestException('INVALID_ID');
    return this.writer.transaction(async (db) => {
      const actor = await requireOwner(db, subject);
      const result = await db.query(
        `UPDATE announcements SET status=$1,published_at=CASE WHEN $1='PUBLISHED' THEN COALESCE(published_at,now()) ELSE published_at END,updated_by=$2,updated_at=now() WHERE id=$3 AND status<>'ARCHIVED' RETURNING id`,
        [action, actor, value],
      );
      if (!result.rows[0]) throw new NotFoundException('ANNOUNCEMENT_NOT_FOUND');
      await this.audit(db, actor, subject, `ANNOUNCEMENT_${action}`, value);
      return this.readAdmin(db, value);
    });
  }
  private audit(db: ReadExecutor, actor: string, subject: string, action: string, id: string) {
    return db.query(
      `INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,aggregate_id,metadata) VALUES($1,$2,$3,'announcement',$4,'{"source":"api-v2"}'::jsonb)`,
      [actor, subject, action, id],
    );
  }
  private async readAdmin(db: ReadExecutor, value: string) {
    const row = (await db.query(`${adminSelect} WHERE a.id=$1`, [value])).rows[0];
    if (!row) throw new NotFoundException('ANNOUNCEMENT_NOT_FOUND');
    return dto(row, true);
  }
}
