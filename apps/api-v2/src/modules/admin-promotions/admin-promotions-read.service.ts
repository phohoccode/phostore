import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import {
  promotionSelect,
  promotionDto,
  promotionQuery,
  type PromotionRow,
} from './admin-promotions.model.js';

@Injectable()
export class AdminPromotionsReadService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  list(input: unknown, subject: string) {
    const parsed = promotionQuery.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const q = parsed.data;
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const result = await reader.query<{ total: number; items: PromotionRow[] }>(
        `WITH filtered AS NOT MATERIALIZED (
        ${promotionSelect} WHERE ($1::text IS NULL OR d.visibility=$1) AND ($2::boolean IS NULL OR d.is_active=$2)
      ), page AS (SELECT * FROM filtered ORDER BY updated_at DESC,id LIMIT $3 OFFSET $4)
      SELECT (SELECT count(*)::int FROM filtered) total,COALESCE((SELECT json_agg(page ORDER BY updated_at DESC,id) FROM page),'[]'::json) items`,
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
      if (!row) throw new NotFoundException();
      return promotionDto(row);
    });
  }
}
