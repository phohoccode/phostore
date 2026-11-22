import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  catalogProductDto,
  safeMoney,
} from '@sumistore/catalog/catalog-product-model';
import { catalogProductSelect } from '@sumistore/catalog/catalog-product-query';
import { catalogPublishReasonCodes } from '@sumistore/contracts';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { CatalogMutationError } from '../../common/filters/http-errors.js';
import { draftPatch } from './admin-catalog.model.js';

@Injectable()
export class AdminCatalogWriteService {
  constructor(
    @Inject(AdminWriteDatabaseService) private readonly database: AdminWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  update(id: string, input: unknown, subject: string, requestId: string) {
    const parsed = draftPatch.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const patch = parsed.data;
    return this.database.transaction(async (writer) => {
      const role = await requireMembership(writer, subject);
      const actorId = (
        await writer.query<{ id: string }>(
          "SELECT id FROM admin_users WHERE auth_subject=$1 AND active=true AND role IN ('ADMIN','OWNER')",
          [subject],
        )
      ).rows[0]!.id;
      const current = (
        await writer.query(`${catalogProductSelect} WHERE s.id=$1 FOR UPDATE OF s`, [id])
      ).rows[0];
      if (!current) throw new NotFoundException();
      if (current.version !== patch.version)
        throw new CatalogMutationError('STALE_PRODUCT_VERSION');
      await writer.query(
        'SELECT id FROM supplier_products WHERE id=(SELECT supplier_product_id FROM store_products WHERE id=$1) FOR UPDATE',
        [id],
      );
      await writer.query(
        'SELECT id FROM supplier_offers WHERE id=(SELECT supplier_offer_id FROM store_products WHERE id=$1) FOR UPDATE',
        [id],
      );
      const next = {
        ...current,
        title_approved: Boolean(current.title_approved) || patch.title !== undefined,
        overrides_updated_at: current.overrides_updated_at ?? new Date(),
        display_name: patch.title ?? current.display_name,
        display_description:
          patch.description !== undefined ? patch.description : current.display_description,
        sale_price_vnd:
          patch.salePriceVnd !== undefined ? patch.salePriceVnd : current.sale_price_vnd,
        sellable: patch.isPublished ?? current.sellable,
        margin_floor_bps: patch.minimumMarginBps ?? current.margin_floor_bps,
        reviewed_cost_price_vnd: current.reviewed_cost_price_vnd,
      };
      const policy = {
        minMarginBps: this.config.API_V2_CATALOG_MIN_MARGIN_BPS,
        maxAgeSeconds: this.config.API_V2_STOCK_MAX_AGE_SECONDS,
        lowBalanceVnd: this.config.API_V2_LOW_BALANCE_THRESHOLD_VND,
        costIncreaseHaltBps: this.config.API_V2_CATALOG_COST_INCREASE_HALT_BPS,
      };
      const dto = catalogProductDto(next, policy, Date.now());
      if (!current.sellable && patch.isPublished === true && !dto.effectiveSellable)
        throw new CatalogMutationError(
          'PUBLISH_VALIDATION_FAILED',
          catalogPublishReasonCodes(dto.warnings),
        );
      const acknowledgedCost = safeMoney(current.cost_price_vnd);
      await writer.query(
        `UPDATE store_products SET display_name=$2,display_description=$3,sale_price_vnd=$4,
          sellable=$5,sort_order=COALESCE($6,sort_order),margin_floor_bps=$7,version=version+1,
          overrides_updated_at=now(),reviewed_cost_price_vnd=$8,usage_instructions=$9,warranty_policy=$10,
          updated_at=now() WHERE id=$1 AND version=$11 RETURNING id`,
        [
          id,
          next.display_name,
          next.display_description,
          next.sale_price_vnd,
          next.sellable,
          patch.sortOrder ?? null,
          next.margin_floor_bps,
          acknowledgedCost,
          patch.usageInstructions !== undefined
            ? patch.usageInstructions
            : current.usage_instructions,
          patch.warrantyPolicy !== undefined ? patch.warrantyPolicy : current.warranty_policy,
          patch.version,
        ],
      );
      await writer.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('STORE_PRODUCT_UPDATED','store_product',$1,$2,$3::jsonb)`,
        [
          id,
          subject,
          JSON.stringify({
            source: 'api-v2',
            requestId,
            previousVersion: current.version,
            version: current.version + 1,
            fields: Object.keys(patch).filter((key) => key !== 'version'),
            previousPriceVnd: safeMoney(current.sale_price_vnd),
            priceVnd: safeMoney(next.sale_price_vnd),
            previousPublished: current.sellable,
            published: next.sellable,
            actorRole: role,
            actorId,
          }),
        ],
      );
      const updated = (await writer.query(`${catalogProductSelect} WHERE s.id=$1`, [id])).rows[0];
      if (!updated) throw new CatalogMutationError('STALE_PRODUCT_VERSION');
      return catalogProductDto(updated, policy);
    });
  }
}
