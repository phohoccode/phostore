import type { Pool } from 'pg';
import { catalogPublishReasonCodes, type CatalogProductDto } from '@sumistore/contracts';
import { productPatchSchema } from './catalog-contracts.js';
import {
  catalogProductDto,
  CatalogPublishValidationError,
  safeMoney,
  type CatalogPolicy,
} from './catalog-product-model.js';
import { catalogProductSelect } from './catalog-product-query.js';
import { CatalogError } from './sync-types.js';

/** Product mutations own row locks, optimistic versioning, publish validation and audit atomically. */
export class CatalogProductWrite {
  constructor(
    private readonly pool: Pool,
    private readonly policy: CatalogPolicy,
  ) {}
  async update(id: string, input: unknown, actor: string): Promise<CatalogProductDto> {
    const parsed = productPatchSchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_PRODUCT_PATCH', 400);
    const p = parsed.data,
      client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const r = (await client.query(`${catalogProductSelect} WHERE s.id=$1 FOR UPDATE OF s`, [id]))
        .rows[0];
      if (!r) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
      await client.query(
        'SELECT id FROM supplier_products WHERE id=(SELECT supplier_product_id FROM store_products WHERE id=$1) FOR UPDATE',
        [id],
      );
      await client.query(
        'SELECT id FROM supplier_offers WHERE id=(SELECT supplier_offer_id FROM store_products WHERE id=$1) FOR UPDATE',
        [id],
      );
      if (r.version !== p.version) throw new CatalogError('STALE_PRODUCT_VERSION');
      const next = {
        ...r,
        // The title supplied in this transaction becomes the explicit customer-safe approval
        // recorded by the audit write below. A price/publish-only edit must remain blocked.
        title_approved: Boolean(r.title_approved) || p.title !== undefined,
        overrides_updated_at: r.overrides_updated_at ?? new Date(),
        display_name: p.title ?? r.display_name,
        display_description: p.description !== undefined ? p.description : r.display_description,
        sale_price_vnd: p.salePriceVnd !== undefined ? p.salePriceVnd : r.sale_price_vnd,
        sellable: p.isPublished ?? r.sellable,
        margin_floor_bps: p.minimumMarginBps ?? r.margin_floor_bps,
        // Validate activation against the last explicitly reviewed supplier
        // cost. The current cost is acknowledged only after the write passes.
        reviewed_cost_price_vnd: r.reviewed_cost_price_vnd,
      };
      const evaluatedAt = Date.now();
      const dto = catalogProductDto(next, this.policy, evaluatedAt);
      // Only false -> true activates the product. Repeated true on a published
      // row is an edit; supplier/margin/freshness gates still control availability.
      const activating = !r.sellable && p.isPublished === true;
      if (activating && !dto.effectiveSellable)
        throw new CatalogPublishValidationError(catalogPublishReasonCodes(dto.warnings), {
          requestedPublish: true,
          persistedPublished: Boolean(r.sellable),
          version: p.version,
          effectiveSellable: false,
          evaluatedAt: new Date(evaluatedAt).toISOString(),
          lastSyncedAt: dto.lastSyncedAt,
          maxAgeSeconds: this.policy.maxAgeSeconds,
          supplierActive: dto.supplier.active,
          stockStatus: dto.stockStatus,
          availableStock: dto.availableStock,
          salePriceVnd: dto.salePriceVnd,
          supplierCostVnd: dto.supplierCostVnd,
          marginBps: dto.marginBps,
          minimumMarginBps: dto.minimumMarginBps,
          reviewedCostVnd: safeMoney(r.reviewed_cost_price_vnd),
        });
      const acknowledgedCost = safeMoney(r.cost_price_vnd);
      await client.query(
        'UPDATE store_products SET display_name=$2,display_description=$3,sale_price_vnd=$4,sellable=$5,sort_order=COALESCE($6,sort_order),margin_floor_bps=$7,version=version+1,overrides_updated_at=now(),reviewed_cost_price_vnd=$8,usage_instructions=$9,warranty_policy=$10 WHERE id=$1',
        [
          id,
          next.display_name,
          next.display_description,
          next.sale_price_vnd,
          next.sellable,
          p.sortOrder ?? null,
          next.margin_floor_bps,
          acknowledgedCost,
          p.usageInstructions !== undefined ? p.usageInstructions : r.usage_instructions,
          p.warrantyPolicy !== undefined ? p.warrantyPolicy : r.warranty_policy,
        ],
      );
      await client.query(
        "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('STORE_PRODUCT_UPDATED','store_product',$1,$2,$3)",
        [
          id,
          actor,
          JSON.stringify({
            previousVersion: r.version,
            version: r.version + 1,
            fields: Object.keys(p).filter((k) => k !== 'version'),
            previousPriceVnd: safeMoney(r.sale_price_vnd),
            priceVnd: safeMoney(next.sale_price_vnd),
            previousPublished: r.sellable,
            published: next.sellable,
          }),
        ],
      );
      const updated = catalogProductDto(
        (await client.query(`${catalogProductSelect} WHERE s.id=$1`, [id])).rows[0],
        this.policy,
      );
      await client.query('COMMIT');
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
