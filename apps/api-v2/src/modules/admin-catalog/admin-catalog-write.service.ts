import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CatalogMutationError } from '../../common/filters/http-errors.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { requireOwner, auditMutation } from '../../common/database/admin-mutation.js';
import {
  adminProductColumns,
  adminProductDto,
  draftPatch,
  type AdminProductRow,
} from './admin-catalog.model.js';

@Injectable()
export class AdminCatalogWriteService {
  constructor(
    @Inject(AdminWriteDatabaseService) private readonly database: AdminWriteDatabaseService,
  ) {}
  update(id: string, input: unknown, subject: string, requestId: string) {
    const parsed = draftPatch.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const patch = parsed.data;
    return this.database.transaction(async (writer) => {
      // READ COMMITTED rechecks membership before the CAS statement too.
      const actorId = await requireOwner(writer, subject);
      const result = await writer.query<AdminProductRow>(
        `SELECT ${adminProductColumns} FROM store_products WHERE id=$1 FOR UPDATE`,
        [id],
      );
      const current = result.rows[0];
      if (!current) throw new NotFoundException();
      if (current.version !== patch.version)
        throw new CatalogMutationError('STALE_PRODUCT_VERSION');
      if (current.sellable) throw new CatalogMutationError('PUBLISHED_PRODUCT_READ_ONLY');
      const updated = await writer.query<AdminProductRow>(
        `UPDATE store_products SET display_name=$3,display_description=$4,sale_price_vnd=$5,
          version=version+1,overrides_updated_at=now(),updated_at=now()
         WHERE id=$1 AND version=$2 AND sellable=false
          AND EXISTS(SELECT 1 FROM admin_users WHERE auth_subject=$6 AND active=true AND role='OWNER')
         RETURNING ${adminProductColumns}`,
        [
          id,
          patch.version,
          patch.title ?? current.display_name,
          patch.description === undefined ? current.display_description : patch.description,
          patch.salePriceVnd === undefined ? current.sale_price_vnd : patch.salePriceVnd,
          subject,
        ],
      );
      if (!updated.rows[0]) throw new CatalogMutationError('STALE_PRODUCT_VERSION');
      const dto = adminProductDto(updated.rows[0]);
      await auditMutation(writer, {
        actorId,
        subject,
        requestId,
        id,
        action: 'STORE_PRODUCT_UPDATED',
        aggregate: 'store_product',
        metadata: {
          previousVersion: current.version,
          version: dto.version,
          fields: Object.keys(patch).filter((key) => key !== 'version'),
          previousPriceVnd: adminProductDto(current).salePriceVnd,
          priceVnd: dto.salePriceVnd,
          previousPublished: false,
          published: false,
        },
      });
      return dto;
    });
  }
}
