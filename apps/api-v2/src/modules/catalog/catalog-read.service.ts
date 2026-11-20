import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { parseQuery, productDto, type ProductRow } from './catalog-read.model.js';
import { publicRows, stockCtes } from './catalog-read.sql.js';

@Injectable()
export class CatalogReadService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  categories() {
    return this.database.read(async (reader) => {
      const result = await reader.query<{ id: string; name: string; product_count: number }>(
        `SELECT category_id AS id,category_name AS name,count(*)::integer AS product_count
         FROM (${publicRows}) products WHERE category_id IS NOT NULL
         GROUP BY category_id,category_name ORDER BY category_name,category_id`,
      );
      return result.rows.map((row) => ({
        id: row.id,
        slug: `category-${row.id}`,
        name: row.name,
        productCount: row.product_count,
      }));
    });
  }

  products(input: unknown) {
    const q = parseQuery(input);
    const order =
      q.sort === 'price_asc'
        ? 'sale_price_vnd ASC,id ASC'
        : q.sort === 'price_desc'
          ? 'sale_price_vnd DESC,id ASC'
          : 'updated_at DESC,id ASC';
    const search = q.q.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
    return this.database.read(async (reader) => {
      const result = await reader.query<{ total: number; items: ProductRow[] }>(
        `WITH candidates AS (
          SELECT * FROM (${publicRows}) public_products
          WHERE ($1='' OR display_name ILIKE '%'||$1||'%' ESCAPE '\\'
            OR display_description ILIKE '%'||$1||'%' ESCAPE '\\')
            AND ($2::uuid IS NULL OR category_id=$2)
        ), ${stockCtes('$3')}, filtered AS NOT MATERIALIZED (
          SELECT * FROM stocked WHERE ($4::text IS NULL OR availability=$4)
        ), page AS (
          SELECT * FROM filtered ORDER BY ${order} LIMIT $5 OFFSET $6
        )
        SELECT (SELECT count(*)::integer FROM filtered) AS total,
          COALESCE((SELECT json_agg(page ORDER BY ${order}) FROM page),'[]'::json) AS items`,
        [
          search,
          q.category ?? null,
          this.config.API_V2_STOCK_MAX_AGE_SECONDS,
          q.availability ?? null,
          q.limit,
          (q.page - 1) * q.limit,
        ],
      );
      const row = result.rows[0]!;
      return {
        items: row.items.map(productDto),
        page: q.page,
        limit: q.limit,
        total: row.total,
        hasNext: q.page * q.limit < row.total,
      };
    });
  }

  detail(slug: string) {
    const parsed = z
      .string()
      .uuid()
      .safeParse(slug.replace(/^product-/, ''));
    if (!parsed.success) throw new NotFoundException();
    return this.database.read(async (reader) => {
      const result = await reader.query<ProductRow>(
        `WITH candidates AS (SELECT * FROM (${publicRows}) products WHERE id=$1),
          ${stockCtes('$2')} SELECT * FROM stocked`,
        [parsed.data, this.config.API_V2_STOCK_MAX_AGE_SECONDS],
      );
      if (!result.rows[0]) throw new NotFoundException();
      return productDto(result.rows[0]);
    });
  }
}
