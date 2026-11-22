import { ForbiddenException, HttpException, Inject, Injectable } from '@nestjs/common';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { AdminMutationError } from '../../common/filters/http-errors.js';
import {
  promotionCreate,
  promotionReplace,
  promotionPatch,
  promotionArchive,
  promotionSelect,
  promotionDto,
  type PromotionRules,
  type PromotionRow,
} from './admin-promotions.model.js';

async function detail(writer: ReadExecutor, id: string) {
  const row = (await writer.query<PromotionRow>(`${promotionSelect} WHERE d.id=$1`, [id])).rows[0];
  if (!row) throw new HttpException('DISCOUNT_NOT_FOUND', 404);
  return promotionDto(row);
}
async function actor(writer: ReadExecutor, subject: string) {
  const row = (
    await writer.query<{ id: string }>(
      "SELECT id FROM admin_users WHERE auth_subject=$1 AND active=true AND role IN ('ADMIN','OWNER')",
      [subject],
    )
  ).rows[0];
  if (!row) throw new ForbiddenException('ADMIN_FORBIDDEN');
  return row.id;
}
async function audit(
  writer: ReadExecutor,
  actorId: string,
  subject: string,
  requestId: string,
  action: string,
  id: string,
  metadata: Record<string, unknown>,
) {
  await writer.query(
    "INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,aggregate_id,metadata) VALUES($1,$2,$3,'discount_code',$4,$5::jsonb)",
    [actorId, subject, action, id, JSON.stringify({ ...metadata, source: 'api-v2', requestId })],
  );
}
async function lock(writer: ReadExecutor, id: string, revision: number) {
  const row = (
    await writer.query<{ revision: number }>(
      'SELECT revision FROM discount_codes WHERE id=$1 FOR UPDATE',
      [id],
    )
  ).rows[0];
  if (!row) throw new HttpException('DISCOUNT_NOT_FOUND', 404);
  if (row.revision !== revision) throw new AdminMutationError('DISCOUNT_CONFLICT');
}
async function scopes(writer: ReadExecutor, id: string, rules: PromotionRules) {
  if (rules.scope === 'ALL') return;
  const column = rules.scope === 'PRODUCTS' ? 'product_id' : 'category_id';
  const table = rules.scope === 'PRODUCTS' ? 'store_products' : 'categories';
  const found = await writer.query<{ id: string }>(
    `SELECT id FROM ${table} WHERE id=ANY($1::uuid[])`,
    [rules.scopeIds],
  );
  if (found.rows.length !== rules.scopeIds.length)
    throw new AdminMutationError('DISCOUNT_SCOPE_INVALID');
  await writer.query(
    `INSERT INTO discount_code_scopes(code_id,${column}) SELECT $1,value FROM unnest($2::uuid[]) value`,
    [id, rules.scopeIds],
  );
}
@Injectable()
export class AdminPromotionsWriteService {
  constructor(
    @Inject(AdminWriteDatabaseService) private readonly database: AdminWriteDatabaseService,
  ) {}
  create(input: unknown, subject: string, requestId: string) {
    const parsed = promotionCreate.safeParse(input);
    if (!parsed.success) throw new HttpException('INVALID_DISCOUNT', 400);
    const p = 'rules' in parsed.data ? parsed.data.rules : parsed.data;
    const requestedId = 'rules' in parsed.data ? parsed.data.id : null;
    return this.database.transaction(async (writer) => {
      const actorId = await actor(writer, subject);
      const inserted = await writer.query<{ id: string }>(
        `INSERT INTO discount_codes(id,code,discount_type,discount_value,max_discount_vnd,min_order_vnd,starts_at,expires_at,
        is_active,visibility,scope,total_usage_limit,per_customer_limit,created_by,updated_by)
        VALUES(COALESCE($1::uuid,gen_random_uuid()),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14)
        RETURNING id`,
        [
          requestedId,
          p.code,
          p.discountType,
          p.discountValue,
          p.maxDiscountVnd,
          p.minOrderVnd,
          p.startsAt,
          p.expiresAt,
          p.isActive,
          p.visibility,
          p.scope,
          p.totalUsageLimit,
          p.perCustomerLimit,
          actorId,
        ],
      );
      const id = inserted.rows[0]!.id;
      await scopes(writer, id, p);
      const result = await detail(writer, id);
      await audit(writer, actorId, subject, requestId, 'DISCOUNT_CREATED', id, {
        revision: result.revision,
      });
      return result;
    }).catch((error) => {
      if (error instanceof AdminMutationError && error.safeCode === 'RESOURCE_CONFLICT')
        throw new AdminMutationError('DISCOUNT_CODE_EXISTS');
      if (error instanceof AdminMutationError && error.safeCode === 'INVALID_REFERENCE')
        throw new AdminMutationError('DISCOUNT_SCOPE_INVALID');
      throw error;
    });
  }
  replace(id: string, input: unknown, subject: string, requestId: string) {
    const parsed = promotionReplace.safeParse(input);
    if (!parsed.success) throw new HttpException('INVALID_DISCOUNT', 400);
    const { revision, rules: p } = parsed.data;
    return this.database.transaction(async (writer) => {
      const actorId = await actor(writer, subject);
      await lock(writer, id, revision);
      // V1 checkout locks this same discount row before making a reservation.
      if (
        (await writer.query(
          `SELECT 1 FROM discount_reservations WHERE code_id=$1
           UNION ALL SELECT 1 FROM api_v2_checkout_discount_reservations WHERE code_id=$1 LIMIT 1`,
          [id],
        ))
          .rows.length
      )
        throw new AdminMutationError('DISCOUNT_RULES_LOCKED');
      const updated = await writer.query(
        `UPDATE discount_codes SET code=$3,discount_type=$4,discount_value=$5,max_discount_vnd=$6,min_order_vnd=$7,
        starts_at=$8,expires_at=$9,is_active=$10,visibility=$11,scope=$12,total_usage_limit=$13,per_customer_limit=$14,
        revision=revision+1,updated_by=$15,updated_at=clock_timestamp() WHERE id=$1 AND revision=$2 RETURNING id`,
        [
          id,
          revision,
          p.code,
          p.discountType,
          p.discountValue,
          p.maxDiscountVnd,
          p.minOrderVnd,
          p.startsAt,
          p.expiresAt,
          p.isActive,
          p.visibility,
          p.scope,
          p.totalUsageLimit,
          p.perCustomerLimit,
          actorId,
        ],
      );
      if (!updated.rows.length) throw new AdminMutationError('DISCOUNT_CONFLICT');
      await writer.query('DELETE FROM discount_code_scopes WHERE code_id=$1', [id]);
      await scopes(writer, id, p);
      const result = await detail(writer, id);
      await audit(writer, actorId, subject, requestId, 'DISCOUNT_UPDATED', id, {
        previousRevision: revision,
        revision: result.revision,
      });
      return result;
    }).catch((error) => {
      if (error instanceof AdminMutationError && error.safeCode === 'RESOURCE_CONFLICT')
        throw new AdminMutationError('DISCOUNT_CODE_EXISTS');
      if (error instanceof AdminMutationError && error.safeCode === 'INVALID_REFERENCE')
        throw new AdminMutationError('DISCOUNT_SCOPE_INVALID');
      throw error;
    });
  }
  patch(id: string, input: unknown, subject: string, requestId: string, archive = false) {
    const parsed = archive ? promotionArchive.safeParse(input) : promotionPatch.safeParse(input);
    if (!parsed.success) throw new HttpException('INVALID_DISCOUNT', 400);
    const p = promotionPatch.parse(archive ? { ...parsed.data, isActive: false } : parsed.data);
    return this.database.transaction(async (writer) => {
      const actorId = await actor(writer, subject);
      await lock(writer, id, p.revision);
      const updated = await writer.query(
        `UPDATE discount_codes SET is_active=COALESCE($3,is_active),visibility=COALESCE($4,visibility),
        revision=revision+1,updated_by=$5,updated_at=clock_timestamp() WHERE id=$1 AND revision=$2 RETURNING id`,
        [id, p.revision, p.isActive ?? null, p.visibility ?? null, actorId],
      );
      if (!updated.rows.length) throw new AdminMutationError('DISCOUNT_CONFLICT');
      const result = await detail(writer, id);
      await audit(
        writer,
        actorId,
        subject,
        requestId,
        archive ? 'DISCOUNT_ARCHIVED' : 'DISCOUNT_STATUS_UPDATED',
        id,
        { previousRevision: p.revision, revision: result.revision },
      );
      return result;
    });
  }
}
