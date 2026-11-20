import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { requireOwner, auditMutation } from '../../common/database/admin-mutation.js';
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
  if (!row) throw new NotFoundException();
  return promotionDto(row);
}
async function lock(writer: ReadExecutor, id: string, revision: number) {
  const row = (
    await writer.query<{ revision: number }>(
      'SELECT revision FROM discount_codes WHERE id=$1 FOR UPDATE',
      [id],
    )
  ).rows[0];
  if (!row) throw new NotFoundException();
  if (row.revision !== revision) throw new AdminMutationError('REVISION_CONFLICT');
}
async function scopes(writer: ReadExecutor, id: string, rules: PromotionRules) {
  if (rules.scope === 'ALL') return;
  const column = rules.scope === 'PRODUCTS' ? 'product_id' : 'category_id';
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
    if (!parsed.success) throw new BadRequestException();
    const { id, rules: p } = parsed.data;
    return this.database.transaction(async (writer) => {
      const actorId = await requireOwner(writer, subject);
      await writer.query(
        `INSERT INTO discount_codes(id,code,discount_type,discount_value,max_discount_vnd,min_order_vnd,starts_at,expires_at,
        is_active,visibility,scope,total_usage_limit,per_customer_limit,created_by,updated_by)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14)`,
        [
          id,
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
      await scopes(writer, id, p);
      const result = await detail(writer, id);
      await auditMutation(writer, {
        actorId,
        subject,
        requestId,
        id,
        action: 'DISCOUNT_CREATED',
        aggregate: 'discount_code',
        metadata: { revision: result.revision },
      });
      return result;
    });
  }
  replace(id: string, input: unknown, subject: string, requestId: string) {
    const parsed = promotionReplace.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const { revision, rules: p } = parsed.data;
    return this.database.transaction(async (writer) => {
      const actorId = await requireOwner(writer, subject);
      await lock(writer, id, revision);
      // V1 checkout locks this same discount row before making a reservation.
      if (
        (await writer.query('SELECT 1 FROM discount_reservations WHERE code_id=$1 LIMIT 1', [id]))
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
      if (!updated.rows.length) throw new AdminMutationError('REVISION_CONFLICT');
      await writer.query('DELETE FROM discount_code_scopes WHERE code_id=$1', [id]);
      await scopes(writer, id, p);
      const result = await detail(writer, id);
      await auditMutation(writer, {
        actorId,
        subject,
        requestId,
        id,
        action: 'DISCOUNT_UPDATED',
        aggregate: 'discount_code',
        metadata: { previousRevision: revision, revision: result.revision },
      });
      return result;
    });
  }
  patch(id: string, input: unknown, subject: string, requestId: string, archive = false) {
    const parsed = archive ? promotionArchive.safeParse(input) : promotionPatch.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const p = promotionPatch.parse(archive ? { ...parsed.data, isActive: false } : parsed.data);
    return this.database.transaction(async (writer) => {
      const actorId = await requireOwner(writer, subject);
      await lock(writer, id, p.revision);
      const updated = await writer.query(
        `UPDATE discount_codes SET is_active=COALESCE($3,is_active),visibility=COALESCE($4,visibility),
        revision=revision+1,updated_by=$5,updated_at=clock_timestamp() WHERE id=$1 AND revision=$2 RETURNING id`,
        [id, p.revision, p.isActive ?? null, p.visibility ?? null, actorId],
      );
      if (!updated.rows.length) throw new AdminMutationError('REVISION_CONFLICT');
      const result = await detail(writer, id);
      await auditMutation(writer, {
        actorId,
        subject,
        requestId,
        id,
        action: archive ? 'DISCOUNT_ARCHIVED' : 'DISCOUNT_UPDATED',
        aggregate: 'discount_code',
        metadata: { previousRevision: p.revision, revision: result.revision },
      });
      return result;
    });
  }
}
