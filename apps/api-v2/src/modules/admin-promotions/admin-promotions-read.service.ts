import { HttpException, Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import type { PublicDiscount } from '@sumistore/contracts';
import {
  promotionSelect,
  promotionDto,
  promotionQuery,
  type PromotionRow,
} from './admin-promotions.model.js';

@Injectable()
export class AdminPromotionsReadService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  publicList() {
    return this.database.read(async (db) => {
      const result = await db.query<PromotionRow>(
        `${promotionSelect} WHERE d.is_active AND d.visibility='PUBLIC' AND d.starts_at<=now()
           AND (d.expires_at IS NULL OR d.expires_at>now())
           AND (d.total_usage_limit IS NULL OR d.total_usage_limit>usage.reserved+usage.redeemed)
         ORDER BY d.created_at DESC,d.id LIMIT 50`,
      );
      const items = result.rows.map((row): PublicDiscount => {
        const dto = promotionDto(row);
        return {
          code: dto.code,
          discountType: dto.discountType,
          discountValue: dto.discountValue,
          minOrderVnd: dto.minOrderVnd,
          maxDiscountVnd: dto.maxDiscountVnd,
          startsAt: dto.startsAt!,
          expiresAt: dto.expiresAt,
          scope: dto.scope,
          scopeIds: dto.scopeIds,
        };
      });
      return { items };
    });
  }
  list(input: unknown, subject: string) {
    const parsed = promotionQuery.safeParse(input);
    if (!parsed.success) throw new HttpException('INVALID_QUERY', 400);
    const q = parsed.data;
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const result = await reader.query<{ total: number; items: PromotionRow[] }>(
        `WITH filtered AS NOT MATERIALIZED (
        ${promotionSelect} WHERE ($1::text IS NULL OR d.visibility=$1) AND ($2::boolean IS NULL OR d.is_active=$2)
      ), page AS (SELECT * FROM filtered ORDER BY created_at DESC,id LIMIT $3 OFFSET $4)
      SELECT (SELECT count(*)::int FROM filtered) total,COALESCE((SELECT json_agg(page ORDER BY created_at DESC,id) FROM page),'[]'::json) items`,
        [
          q.visibility ?? null,
          q.active === undefined ? null : q.active === 'true',
          q.limit,
          (q.page - 1) * q.limit,
        ],
      );
      const row = result.rows[0]!;
      return { items: row.items.map(promotionDto), total: row.total, page: q.page, limit: q.limit };
    });
  }
  detail(id: string, subject: string) {
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const row = (await reader.query<PromotionRow>(`${promotionSelect} WHERE d.id=$1`, [id]))
        .rows[0];
      if (!row) throw new HttpException('DISCOUNT_NOT_FOUND', 404);
      return promotionDto(row);
    });
  }
}
