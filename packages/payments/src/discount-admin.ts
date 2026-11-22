import type { Pool, PoolClient, QueryResultRow } from 'pg';
import type {
  AdminDiscountCode,
  DiscountCodeInput,
  DiscountListQuery,
  DiscountPage,
  PublicDiscount,
} from '@sumistore/contracts';
import { discountInputSchema, normalizeDiscountCode } from './discounts.js';
import { PaymentError } from './payment-shared.js';

const projection = `SELECT d.*,COALESCE((SELECT jsonb_agg(COALESCE(s.product_id,s.category_id) ORDER BY s.id) FROM discount_code_scopes s WHERE s.code_id=d.id),'[]') AS scope_ids,
 (SELECT count(*)::int FROM discount_reservations r WHERE r.code_id=d.id AND r.state='RESERVED') AS reserved,
 (SELECT count(*)::int FROM discount_reservations r WHERE r.code_id=d.id AND r.state='REDEEMED') AS redeemed,
 (SELECT count(*)::int FROM discount_reservations r WHERE r.code_id=d.id AND r.state='RELEASED') AS released FROM discount_codes d`;
function map(r: QueryResultRow): AdminDiscountCode {
  return {
    id: r.id,
    code: r.code,
    discountType: r.discount_type,
    discountValue: Number(r.discount_value),
    maxDiscountVnd: r.max_discount_vnd === null ? null : Number(r.max_discount_vnd),
    minOrderVnd: Number(r.min_order_vnd),
    startsAt: new Date(r.starts_at).toISOString(),
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    isActive: r.is_active,
    visibility: r.visibility,
    scope: r.scope,
    scopeIds: r.scope_ids,
    totalUsageLimit: r.total_usage_limit,
    perCustomerLimit: r.per_customer_limit,
    revision: r.revision,
    createdBy: r.created_by,
    updatedBy: r.updated_by,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    usage: { reserved: r.reserved, redeemed: r.redeemed, released: r.released },
  };
}

export class DiscountService {
  constructor(private readonly pool: Pool) {}
  private async tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const value = await fn(c);
      await c.query('COMMIT');
      return value;
    } catch (e) {
      await c.query('ROLLBACK');
      if ((e as { code?: string }).code === '23505')
        throw new PaymentError('DISCOUNT_CODE_EXISTS', 409);
      if ((e as { code?: string }).code === '23503')
        throw new PaymentError('DISCOUNT_SCOPE_INVALID', 400);
      throw e;
    } finally {
      c.release();
    }
  }
  private async actor(c: PoolClient, subject: string) {
    const r = (
      await c.query(
        "SELECT id FROM admin_users WHERE auth_subject=$1 AND active AND role IN ('ADMIN','OWNER') FOR SHARE",
        [subject],
      )
    ).rows[0];
    if (!r) throw new PaymentError('ADMIN_FORBIDDEN', 403);
    return String(r.id);
  }
  private async audit(c: PoolClient, actor: string, id: string, action: string) {
    // No code text, customer PII or rule bodies in audit metadata.
    await c.query(
      "INSERT INTO audit_logs(admin_user_id,action,aggregate_type,aggregate_id) VALUES($1,$2,'DISCOUNT',$3)",
      [actor, action, id],
    );
  }
  async detail(id: string, c: Pick<Pool, 'query'> = this.pool): Promise<AdminDiscountCode> {
    const r = (await c.query(`${projection} WHERE d.id=$1`, [id])).rows[0];
    if (!r) throw new PaymentError('DISCOUNT_NOT_FOUND', 404);
    return map(r);
  }
  async list(q: DiscountListQuery = {}): Promise<DiscountPage> {
    const page = q.page ?? 1,
      limit = q.limit ?? 20;
    const values = [q.visibility ?? null, q.active ?? null];
    const where =
      ' WHERE ($1::text IS NULL OR d.visibility=$1) AND ($2::boolean IS NULL OR d.is_active=$2::boolean)';
    const rows = await this.pool.query(
      `${projection}${where} ORDER BY d.created_at DESC,d.id LIMIT $3 OFFSET $4`,
      [...values, limit, (page - 1) * limit],
    );
    const count = await this.pool.query(
      `SELECT count(*)::int AS n FROM discount_codes d${where}`,
      values,
    );
    return { items: rows.rows.map(map), page, limit, total: count.rows[0]!.n };
  }
  async save(raw: DiscountCodeInput, subject: string, id?: string, revision?: number) {
    const parsed = discountInputSchema.safeParse({ ...raw, code: normalizeDiscountCode(raw.code) });
    if (!parsed.success) throw new PaymentError('INVALID_DISCOUNT', 400);
    const v = parsed.data;
    return this.tx(async (c) => {
      const actor = await this.actor(c, subject);
      if (id) {
        const current = (
          await c.query('SELECT revision FROM discount_codes WHERE id=$1 FOR UPDATE', [id])
        ).rows[0];
        if (!current) throw new PaymentError('DISCOUNT_NOT_FOUND', 404);
        if (current.revision !== revision) throw new PaymentError('DISCOUNT_CONFLICT', 409);
        if (
          (await c.query('SELECT 1 FROM discount_reservations WHERE code_id=$1 LIMIT 1', [id]))
            .rowCount
        )
          throw new PaymentError('DISCOUNT_RULES_LOCKED', 409);
      }
      if (v.scope !== 'ALL') {
        const table = v.scope === 'PRODUCTS' ? 'store_products' : 'categories';
        const found = await c.query(`SELECT id FROM ${table} WHERE id=ANY($1::uuid[])`, [
          v.scopeIds,
        ]);
        if (found.rowCount !== v.scopeIds.length)
          throw new PaymentError('DISCOUNT_SCOPE_INVALID', 400);
      }
      const values = [
        v.code,
        v.discountType,
        v.discountValue,
        v.maxDiscountVnd,
        v.minOrderVnd,
        v.startsAt,
        v.expiresAt,
        v.isActive,
        v.visibility,
        v.scope,
        v.totalUsageLimit,
        v.perCustomerLimit,
        actor,
      ];
      if (id) {
        await c.query(
          `UPDATE discount_codes SET code=$1,discount_type=$2,discount_value=$3,max_discount_vnd=$4,min_order_vnd=$5,starts_at=$6,expires_at=$7,is_active=$8,visibility=$9,scope=$10,total_usage_limit=$11,per_customer_limit=$12,updated_by=$13,revision=revision+1,updated_at=now() WHERE id=$14`,
          [...values, id],
        );
        await c.query('DELETE FROM discount_code_scopes WHERE code_id=$1', [id]);
      } else {
        id = String(
          (
            await c.query(
              `INSERT INTO discount_codes(code,discount_type,discount_value,max_discount_vnd,min_order_vnd,starts_at,expires_at,is_active,visibility,scope,total_usage_limit,per_customer_limit,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13) RETURNING id`,
              values,
            )
          ).rows[0]!.id,
        );
      }
      if (v.scopeIds.length) {
        const column = v.scope === 'PRODUCTS' ? 'product_id' : 'category_id';
        await c.query(
          `INSERT INTO discount_code_scopes(code_id,${column})
           SELECT $1,x FROM unnest($2::uuid[]) AS scope(x)`,
          [id, v.scopeIds],
        );
      }
      await this.audit(
        c,
        actor,
        id,
        revision === undefined ? 'DISCOUNT_CREATED' : 'DISCOUNT_UPDATED',
      );
      return this.detail(id, c);
    });
  }
  async patch(
    id: string,
    input: {
      revision: number;
      isActive?: boolean | undefined;
      visibility?: 'PUBLIC' | 'PRIVATE' | undefined;
    },
    subject: string,
  ) {
    return this.tx(async (c) => {
      const actor = await this.actor(c, subject);
      const r = await c.query(
        'UPDATE discount_codes SET is_active=COALESCE($2,is_active),visibility=COALESCE($3,visibility),revision=revision+1,updated_by=$4,updated_at=now() WHERE id=$1 AND revision=$5 RETURNING id',
        [id, input.isActive ?? null, input.visibility ?? null, actor, input.revision],
      );
      if (!r.rowCount) throw new PaymentError('DISCOUNT_CONFLICT', 409);
      await this.audit(c, actor, id, 'DISCOUNT_STATUS_UPDATED');
      return this.detail(id, c);
    });
  }
  async publicList(): Promise<PublicDiscount[]> {
    const rows = await this.pool.query(
      `${projection} WHERE d.is_active AND d.visibility='PUBLIC' AND d.starts_at<=now() AND (d.expires_at IS NULL OR d.expires_at>now()) AND (d.total_usage_limit IS NULL OR d.total_usage_limit>(SELECT count(*) FROM discount_reservations r WHERE r.code_id=d.id AND r.state IN ('RESERVED','REDEEMED'))) ORDER BY d.created_at DESC,d.id LIMIT 50`,
    );
    return rows.rows.map((r) => {
      const d = map(r);
      return {
        code: d.code,
        discountType: d.discountType,
        discountValue: d.discountValue,
        maxDiscountVnd: d.maxDiscountVnd,
        minOrderVnd: d.minOrderVnd,
        startsAt: d.startsAt,
        expiresAt: d.expiresAt,
        scope: d.scope,
        scopeIds: d.scopeIds,
      };
    });
  }
}
