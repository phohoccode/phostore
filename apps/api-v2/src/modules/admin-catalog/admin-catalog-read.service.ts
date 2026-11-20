import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import {
  adminCatalogQuery,
  adminProductColumns,
  adminProductDto,
  type AdminProductRow,
} from './admin-catalog.model.js';

@Injectable()
export class AdminCatalogReadService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  list(input: unknown, subject: string) {
    const parsed = adminCatalogQuery.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const q = parsed.data;
    const search = q.q.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const result = await reader.query<{ total: number; items: AdminProductRow[] }>(
        `WITH filtered AS NOT MATERIALIZED (
          SELECT ${adminProductColumns} FROM store_products
          WHERE ($1='' OR display_name ILIKE '%'||$1||'%' ESCAPE '\\')
        ), page AS (SELECT * FROM filtered ORDER BY updated_at DESC,id LIMIT $2 OFFSET $3)
        SELECT (SELECT count(*)::int FROM filtered) AS total,
          COALESCE((SELECT json_agg(page ORDER BY updated_at DESC,id) FROM page),'[]'::json) AS items`,
        [search, q.limit, (q.page - 1) * q.limit],
      );
      const resultRow = result.rows[0]!;
      return {
        items: resultRow.items.map(adminProductDto),
        total: resultRow.total,
        page: q.page,
        limit: q.limit,
      };
    });
  }
  detail(id: string, subject: string) {
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const result = await reader.query<AdminProductRow>(
        `SELECT ${adminProductColumns} FROM store_products WHERE id=$1`,
        [id],
      );
      if (!result.rows[0]) throw new NotFoundException();
      return adminProductDto(result.rows[0]);
    });
  }
}
