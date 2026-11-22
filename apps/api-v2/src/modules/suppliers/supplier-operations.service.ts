import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { CatalogSyncService } from '../catalog/catalog-sync.service.js';
import { parseSupplierSalesAction } from '@sumistore/contracts';

const pageQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
const endpoint = z.enum(['products', 'balance', 'orders']);
const refreshInput = z.object({ endpoint }).strict();
const vuaviaProductQuery = z
  .object({
    page: z.coerce.number().int().min(0).max(10000).default(0),
    size: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().max(200).optional(),
    categoryId: z.coerce.number().int().optional(),
  })
  .strict();

@Injectable()
export class SupplierOperationsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CatalogSyncService) private readonly sync: CatalogSyncService,
  ) {}

  snapshot(
    supplierId: 'canboso' | 'vuavia',
    endpointName: string,
    input: unknown,
    subject: string,
  ) {
    const page = pageQuery.safeParse(input ?? {});
    if (!page.success) throw new BadRequestException('INVALID_QUERY');
    const parsedEndpoint = endpoint.safeParse(endpointName);
    if (!parsedEndpoint.success) throw new BadRequestException('INVALID_QUERY');
    return this.database.read(async (db) => {
      await requireMembership(db, subject);
      const row = (
        await db.query<{
          data: unknown;
          fetched_at: Date | string | null;
          last_attempt_at: Date | string | null;
          error_code: string | null;
        }>(
          `SELECT data,fetched_at,last_attempt_at,error_code FROM supplier_read_state WHERE supplier_id=$1 AND endpoint=$2`,
          [supplierId, parsedEndpoint.data],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      const data =
        row.data && typeof row.data === 'object' ? (row.data as Record<string, unknown>) : {};
      const items = Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.products)
          ? data.products
          : Array.isArray(data.orders)
            ? data.orders
            : [];
      return {
        supplierId,
        endpoint: parsedEndpoint.data,
        items: items.slice(
          (page.data.page - 1) * page.data.limit,
          page.data.page * page.data.limit,
        ),
        page: page.data.page,
        limit: page.data.limit,
        total: items.length,
        fetchedAt: row.fetched_at ? new Date(row.fetched_at).toISOString() : null,
        lastAttemptAt: row.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null,
        errorCode: row.error_code,
      };
    });
  }

  status(supplierId: 'canboso' | 'vuavia', subject: string) {
    return this.database.read(async (db) => {
      await requireMembership(db, subject);
      const supplier = (
        await db.query<{ id: string; display_name: string; status: string }>(
          'SELECT id,display_name,status FROM suppliers WHERE id=$1',
          [supplierId],
        )
      ).rows[0];
      if (!supplier) throw new NotFoundException();
      const rows = (
        await db.query<{
          endpoint: string;
          fetched_at: Date | string | null;
          last_attempt_at: Date | string | null;
          error_code: string | null;
        }>(
          'SELECT endpoint,fetched_at,last_attempt_at,error_code FROM supplier_read_state WHERE supplier_id=$1 ORDER BY endpoint',
          [supplierId],
        )
      ).rows;
      return {
        supplierId,
        displayName: supplier.display_name,
        configured: true,
        supplierStatus: supplier.status,
        endpoints: rows.map((row) => ({
          endpoint: row.endpoint,
          fetchedAt: row.fetched_at ? new Date(row.fetched_at).toISOString() : null,
          lastAttemptAt: row.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null,
          errorCode: row.error_code,
        })),
        operations: { refresh: true, purchase: false, reason: 'SALES_CONTROL_STATUS_SEPARATE' },
      };
    });
  }

  vuaviaProducts(input: unknown, subject: string) {
    const parsed = vuaviaProductQuery.safeParse(input ?? {});
    if (!parsed.success) throw new BadRequestException('INVALID_QUERY');
    return this.database.read(async (db) => {
      await requireMembership(db, subject);
      const q = parsed.data;
      const values: unknown[] = [
        q.q ? `%${q.q}%` : null,
        q.categoryId ?? null,
        q.size,
        q.page * q.size,
      ];
      const rows = (
        await db.query(
          `SELECT external_product_id AS id,name,title,description,price_amount,price_currency,metadata FROM supplier_offers WHERE supplier_id='vuavia' AND enabled AND ($1::text IS NULL OR name ILIKE $1 OR external_product_id ILIKE $1) AND ($2::int IS NULL OR (metadata->>'categoryId')::int=$2) ORDER BY external_product_id LIMIT $3 OFFSET $4`,
          values,
        )
      ).rows;
      return {
        items: rows,
        page: q.page,
        size: q.size,
        total: Number(
          (
            await db.query(
              "SELECT count(*)::int AS total FROM supplier_offers WHERE supplier_id='vuavia' AND enabled",
            )
          ).rows[0]?.total ?? 0,
        ),
      };
    });
  }
  vuaviaOrders(input: unknown, subject: string) {
    return this.database.read(async (db) => {
      await requireMembership(db, subject);
      const q = pageQuery.safeParse(input ?? {});
      if (!q.success) throw new BadRequestException('INVALID_QUERY');
      const rows = (
        await db.query(
          `SELECT s.id,s.order_id,s.state,s.supplier_order_code,s.supplier_poll_count AS attempt_count,s.created_at,s.updated_at FROM supplier_purchases s WHERE s.supplier_id='vuavia' ORDER BY s.created_at DESC,s.id DESC LIMIT $1 OFFSET $2`,
          [q.data.limit, (q.data.page - 1) * q.data.limit],
        )
      ).rows;
      return { items: rows, page: q.data.page, limit: q.data.limit, total: rows.length };
    });
  }
  vuaviaOrder(id: string, subject: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('INVALID_QUERY');
    return this.database.read(async (db) => {
      await requireMembership(db, subject);
      const row = (
        await db.query(
          `SELECT s.id,s.order_id,s.state,s.supplier_order_code,s.supplier_poll_count AS attempt_count,s.created_at,s.updated_at FROM supplier_purchases s WHERE s.supplier_id='vuavia' AND s.id=$1`,
          [id],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      return row;
    });
  }
  reconciliation(input: unknown, subject: string) {
    return this.database.read(async (db) => {
      await requireMembership(db, subject);
      const q = pageQuery.safeParse(input ?? {});
      if (!q.success) throw new BadRequestException('INVALID_QUERY');
      const rows = (
        await db.query(
          `SELECT s.id,s.order_id,s.state,s.supplier_order_code,s.supplier_poll_count AS attempt_count,s.created_at,s.updated_at FROM supplier_purchases s WHERE s.supplier_id='vuavia' AND s.state IN ('RECONCILING','FAILED') ORDER BY s.updated_at DESC,s.id DESC LIMIT $1 OFFSET $2`,
          [q.data.limit, (q.data.page - 1) * q.data.limit],
        )
      ).rows;
      return { items: rows, page: q.data.page, limit: q.data.limit, total: rows.length };
    });
  }
  refresh(body: unknown, supplierId: 'canboso' | 'vuavia', subject: string) {
    const parsed = refreshInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('INVALID_INPUT');
    return this.sync.refresh(supplierId, parsed.data.endpoint, subject);
  }
  async syncSupplier(supplierId: string, subject: string) {
    if (supplierId === 'sumistore') {
      const id = await this.sync.start({ kind: 'FULL', trigger: 'manual' }, subject);
      return { supplierId, mode: 'RUN', id, status: 'RUNNING' };
    }
    if (supplierId === 'canboso' || supplierId === 'vuavia') {
      const snapshot = await this.sync.refresh(supplierId, 'products', subject);
      return { supplierId, mode: 'SNAPSHOT', snapshot };
    }
    throw new BadRequestException('INVALID_SUPPLIER_ID');
  }
  sales(supplierId: string, body: unknown, subject: string) {
    const parsed = parseSupplierSalesAction(body);
    if (!parsed) throw new BadRequestException('INVALID_SALES_ACTION');
    return this.sync.salesAction(supplierId, parsed.action, subject, parsed.approval);
  }

  salesStatus(supplierId: string, subject: string) {
    return this.sync.salesStatus(supplierId, subject);
  }
}
