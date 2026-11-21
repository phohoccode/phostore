import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { parsePurchaseInputs } from '@sumistore/payments';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

function runtimeOrFail(runtime: LegacyRuntime) {
  if (!runtime.enabled || !runtime.catalog || !runtime.payments)
    throw new Error('LEGACY_RUNTIME_DISABLED');
  return runtime;
}

@Controller('admin/catalog')
@UseGuards(AdminAuthGuard)
export class LegacyCatalogController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get('offers')
  async offers(@Query() query: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.offers.list(query), requestId: request.id };
  }
  @Get('products')
  async products(@Query() query: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.list(query), requestId: request.id };
  }
  @Get('products/stats')
  async stats(@Query() query: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.stats(query), requestId: request.id };
  }
  @Get('products/:id')
  async detail(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.detail(id), requestId: request.id };
  }
  @Patch('products/:id')
  async update(@Param('id') id: string, @Body() body: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return {
      data: await runtime.catalog!.repository.update(id, body, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Get('categories')
  async categories(@Query() query: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.categories(query), requestId: request.id };
  }
  @Get('sync-runs')
  async runs(@Query('id') id: string | undefined, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.runs(id), requestId: request.id };
  }
  @Get('sync-runs/:id')
  async run(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    const data = (await runtime.catalog!.repository.runs(id))[0];
    if (!data) throw new Error('SYNC_RUN_NOT_FOUND');
    return { data, requestId: request.id };
  }
  @Post('sync-runs')
  async startSync(@Body() body: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.catalog!.sync) throw new Error('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
    const id = await runtime.catalog!.sync.start(body as never, this.identity.subject(request));
    return { data: { id, status: 'RUNNING' }, requestId: request.id };
  }
  @Get('health')
  async health(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.health(), requestId: request.id };
  }
  @Put('products/:id/website-image')
  async replaceImage(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    const match = /^"([1-9][0-9]{0,9})"$/.exec(String(request.headers['if-match'] ?? ''));
    if (!match || !runtime.catalog!.images || !Buffer.isBuffer(request.body))
      throw new Error('PRODUCT_IMAGE_INVALID');
    return {
      data: await runtime.catalog!.images.replace(
        id,
        Number(match[1]),
        request.body,
        this.identity.subject(request),
      ),
      requestId: request.id,
    };
  }
  @Delete('products/:id/website-image')
  async removeImage(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    const match = /^"([1-9][0-9]{0,9})"$/.exec(String(request.headers['if-match'] ?? ''));
    if (!match || request.body !== undefined) throw new Error('PRODUCT_IMAGE_INVALID');
    if (!runtime.catalog!.images) throw new Error('PRODUCT_IMAGE_STORAGE_UNCONFIGURED');
    return {
      data: await runtime.catalog!.images.remove(
        id,
        Number(match[1]),
        this.identity.subject(request),
      ),
      requestId: request.id,
    };
  }
}

@Controller('catalog')
export class LegacyPublicCatalogController {
  constructor(@Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime) {}
  @Get('home')
  async home(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.publicHome(), requestId: request.id };
  }
  @Get('categories')
  async categories(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.publicCategories(), requestId: request.id };
  }
  @Get('products')
  async products(@Query() query: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.publicList(query), requestId: request.id };
  }
  @Get('products/:id')
  async detail(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.catalog!.repository.publicDetail(id), requestId: request.id };
  }
}

@Controller('admin')
@UseGuards(AdminAuthGuard)
export class LegacyAdminEngineController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get('payments')
  async payments(@Query() query: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return {
      data: await runtime.payments!.list(query as never, await this.role(request)),
      requestId: request.id,
    };
  }
  @Get('overview')
  async overview(@Query() query: Record<string, string>, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (runtime.adminRead) {
      const now = new Date();
      const from = query.from ?? new Date(now.getTime() - 30 * 86400000).toISOString();
      const to = query.to ?? now.toISOString();
      return { data: await runtime.adminRead.overview({ from, to }), requestId: request.id };
    }
    const row = (
      await runtime.pool!.query(
        `SELECT count(*)::int AS total,count(*) FILTER (WHERE payment_state='PAID')::int AS paid,count(*) FILTER (WHERE fulfillment_state='DELIVERED')::int AS delivered,COALESCE(sum(CASE WHEN payment_state='PAID' THEN COALESCE(total_snapshot_vnd,sale_price_snapshot_vnd::numeric*quantity) ELSE 0 END),0) AS amount FROM orders`,
      )
    ).rows[0];
    return {
      data: {
        orders: {
          total: Number(row?.total ?? 0),
          paid: Number(row?.paid ?? 0),
          delivered: Number(row?.delivered ?? 0),
          attention: 0,
        },
        paidAmountVnd: { test: Number(row?.amount ?? 0), live: 0, unknown: null },
        workerState: 'UNKNOWN',
        dataUpdatedAt: new Date().toISOString(),
      },
      requestId: request.id,
    };
  }
  @Get('customers')
  async customers(@Query() query: Record<string, string>, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (runtime.adminRead) {
      return {
        data: await runtime.adminRead.listCustomers(
          {
            page: Math.max(1, Number(query.page ?? 1)),
            limit: Math.min(100, Math.max(1, Number(query.limit ?? 25))),
            ...(query.search ? { search: query.search } : {}),
          },
          await this.role(request),
        ),
        requestId: request.id,
      };
    }
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25)));
    const page = Math.max(1, Number(query.page ?? 1));
    const rows = (
      await runtime.pool!.query(
        `SELECT c.id,c.created_at,count(o.id)::int AS order_count,count(o.id) FILTER (WHERE o.payment_state='PAID')::int AS paid_order_count,COALESCE(sum(CASE WHEN o.payment_state='PAID' THEN COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) ELSE 0 END),0) AS spend FROM customers c LEFT JOIN orders o ON o.customer_id=c.id GROUP BY c.id,c.created_at ORDER BY c.created_at DESC,c.id DESC LIMIT $1 OFFSET $2`,
        [limit, (page - 1) * limit],
      )
    ).rows;
    return {
      data: {
        items: rows.map((r) => ({
          customerRef: String(r.id),
          createdAt: new Date(r.created_at).toISOString(),
          orderCount: Number(r.order_count),
          paidOrderCount: Number(r.paid_order_count),
          spendVnd: Number(r.spend),
        })),
        page,
        limit,
        total: rows.length,
      },
      requestId: request.id,
    };
  }
  @Get('customers/:id')
  async customer(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (runtime.adminRead)
      return {
        data: await runtime.adminRead.getCustomer(id, await this.role(request)),
        requestId: request.id,
      };
    const row = (
      await runtime.pool!.query('SELECT id,email,created_at FROM customers WHERE id=$1::uuid', [id])
    ).rows[0];
    if (!row) throw new Error('CUSTOMER_NOT_FOUND');
    return {
      data: {
        customerRef: String(row.id),
        email: row.email ?? null,
        createdAt: new Date(row.created_at).toISOString(),
      },
      requestId: request.id,
    };
  }
  @Get('orders')
  async orders(@Query() query: Record<string, string>, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.adminRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await runtime.adminRead.listOrders(
        {
          page: Math.max(1, Number(query.page ?? 1)),
          limit: Math.min(100, Math.max(1, Number(query.limit ?? 25))),
          ...(query.status ? { status: query.status } : {}),
          ...(query.search ? { search: query.search } : {}),
          ...(query.from ? { from: query.from } : {}),
          ...(query.to ? { to: query.to } : {}),
        },
        await this.role(request),
      ),
      requestId: request.id,
    };
  }
  @Get('orders/:id')
  async order(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.adminRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await runtime.adminRead.getOrder(id, await this.role(request)),
      requestId: request.id,
    };
  }
  @Get('overview/revenue-timeline')
  async revenue(@Query() query: Record<string, string>, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.adminRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await runtime.adminRead.revenueTimeline(
        query.range === 'today' || query.range === 'last7days' ? query.range : 'last30days',
      ),
      requestId: request.id,
    };
  }
  @Get('payments/summary')
  async paymentSummary(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.payments!.metrics(), requestId: request.id };
  }
  @Get('payments/health')
  async paymentHealth(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return { data: await runtime.payments!.health(), requestId: request.id };
  }
  @Get('payments/reconciliation')
  async paymentReconciliation(
    @Query() query: Record<string, unknown>,
    @Req() request: FastifyRequest,
  ) {
    const runtime = runtimeOrFail(this.runtime);
    return {
      data: await runtime.payments!.list(
        { ...(query as Record<string, unknown>), attentionOnly: true } as never,
        await this.role(request),
      ),
      requestId: request.id,
    };
  }
  @Get('payments/:id')
  async payment(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return {
      data: await runtime.payments!.detail(id, await this.role(request)),
      requestId: request.id,
    };
  }
  private async role(request: FastifyRequest) {
    return (request as FastifyRequest & { adminIdentity?: { role?: string } }).adminIdentity
      ?.role === 'owner'
      ? 'owner'
      : ('admin' as const);
  }
}

@Controller('admin/bot-content')
@UseGuards(AdminAuthGuard)
export class LegacyBotContentController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get()
  async read(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.botContent) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await runtime.botContent.read(), requestId: request.id };
  }
  @Patch()
  async update(@Body() body: unknown, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.botContent) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await runtime.botContent.update(body as never, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Post('reset')
  async reset(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.runtime.botContent) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.botContent.update(body as never, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Post('preview')
  async preview(@Body() body: { key?: string; value?: string }, @Req() request: FastifyRequest) {
    if (
      !this.runtime.botContentService ||
      typeof body.key !== 'string' ||
      typeof body.value !== 'string'
    )
      throw new Error('BOT_CONTENT_INVALID_REQUEST');
    return {
      data: this.runtime.botContentService.preview(body.key, body.value),
      requestId: request.id,
    };
  }
}

@Controller('admin')
@UseGuards(AdminAuthGuard)
export class LegacyBotCommandsController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get('bot-commands')
  async commands(@Req() request: FastifyRequest) {
    if (!this.runtime.botContentService) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await this.runtime.botContentService.commands(), requestId: request.id };
  }
  @Post('bot-commands/sync')
  async sync(@Body() body: { revision?: number }, @Req() request: FastifyRequest) {
    if (!this.runtime.botContentService || !Number.isSafeInteger(body.revision))
      throw new Error('BOT_CONTENT_INVALID_REQUEST');
    const revision = body.revision as number;
    return {
      data: await this.runtime.botContentService.sync(revision, this.identity.subject(request)),
      requestId: request.id,
    };
  }
}

@Controller('customer')
@UseGuards(CustomerAuthGuard)
export class LegacyCustomerEngineController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Get('me')
  async me(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    const id = await runtime.customerIdForSubject(this.identity.subject(request));
    const row = (
      await runtime.pool!.query('SELECT id,email,created_at FROM customers WHERE id=$1::uuid', [id])
    ).rows[0];
    if (!row) throw new Error('CUSTOMER_NOT_FOUND');
    return {
      data: {
        customerId: id,
        email: row.email ?? null,
        createdAt: new Date(row.created_at).toISOString(),
      },
      requestId: request.id,
    };
  }
  @Get('overview')
  async overview(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    const id = await runtime.customerIdForSubject(this.identity.subject(request));
    const row = (
      await runtime.pool!.query(
        `SELECT count(*)::int AS total,count(*) FILTER (WHERE payment_state='PAID')::int AS paid,count(*) FILTER (WHERE fulfillment_state='DELIVERED')::int AS delivered,COALESCE(sum(CASE WHEN payment_state='PAID' THEN COALESCE(total_snapshot_vnd,sale_price_snapshot_vnd::numeric*quantity) ELSE 0 END),0) AS amount FROM orders WHERE customer_id=$1::uuid`,
        [id],
      )
    ).rows[0];
    return {
      data: {
        orderCount: Number(row?.total ?? 0),
        paidOrderCount: Number(row?.paid ?? 0),
        deliveredOrderCount: Number(row?.delivered ?? 0),
        paidAmountVnd: Number(row?.amount ?? 0),
        currency: 'VND',
      },
      requestId: request.id,
    };
  }
  @Get('connections')
  async connections(@Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    const id = await runtime.customerIdForSubject(this.identity.subject(request));
    const providers = (
      await runtime.pool!.query(
        'SELECT DISTINCT provider FROM customer_identities WHERE customer_id=$1::uuid AND verified_at IS NOT NULL',
        [id],
      )
    ).rows.map((r) => r.provider);
    return {
      data: {
        items: ['SUPABASE', 'TELEGRAM'].map((provider) => ({
          provider,
          linked: providers.includes(provider),
        })),
        linkingSupported: false,
      },
      requestId: request.id,
    };
  }
  @Get('orders')
  async orders(@Query() query: Record<string, string>, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.customerDashboard) throw new Error('LEGACY_RUNTIME_DISABLED');
    const customerId = await runtime.customerIdForSubject(this.identity.subject(request));
    return {
      data: await runtime.customerDashboard.listOrders(customerId, {
        page: Math.max(1, Number(query.page ?? 1)),
        limit: Math.min(100, Math.max(1, Number(query.limit ?? 20))),
        ...(query.channel ? { channel: query.channel as never } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.from ? { from: query.from } : {}),
        ...(query.to ? { to: query.to } : {}),
      }),
      requestId: request.id,
    };
  }
  @Get('orders/:id/delivery')
  async delivery(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.customerDashboard) throw new Error('LEGACY_RUNTIME_DISABLED');
    const customerId = await runtime.customerIdForSubject(this.identity.subject(request));
    return {
      data: await runtime.customerDashboard.delivery(customerId, id),
      requestId: request.id,
    };
  }
  @Get('orders/:id')
  async order(@Param('id') id: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.customerDashboard) throw new Error('LEGACY_RUNTIME_DISABLED');
    const customerId = await runtime.customerIdForSubject(this.identity.subject(request));
    return { data: await runtime.customerDashboard.detail(customerId, id), requestId: request.id };
  }
  @Post('orders/:id/refund')
  async refund(@Param('id') id: string, @Body() body: unknown, @Req() request: FastifyRequest) {
    if (
      body !== undefined &&
      body !== null &&
      (typeof body !== 'object' || Object.keys(body).length)
    )
      throw new Error('CUSTOMER_REFUND_BODY_INVALID');
    const runtime = runtimeOrFail(this.runtime);
    if (!runtime.customer) throw new Error('LEGACY_RUNTIME_DISABLED');
    const customerId = await runtime.customerIdForSubject(this.identity.subject(request));
    return { data: await runtime.customer.requestRefund(customerId, id), requestId: request.id };
  }
  @Get('checkout/:token')
  async status(@Param('token') token: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return {
      data: await runtime.payments!.websiteStatusForCustomer(
        token,
        await runtime.customerIdForSubject(this.identity.subject(request)),
      ),
      requestId: request.id,
    };
  }
}

@Controller('customer/checkout')
@UseGuards(CustomerAuthGuard)
export class LegacyCheckoutController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Post('quote')
  async quote(
    @Body()
    body: {
      items?: Array<{ productId: string; quantity: number; purchaseInputs?: unknown }>;
      discountCode?: string;
    },
    @Req() request: FastifyRequest,
  ) {
    const runtime = runtimeOrFail(this.runtime);
    const customerId = await runtime.customerIdForSubject(this.identity.subject(request));
    const items = (body.items ?? []).map((item) => ({
      productId: item.productId.replace(/^product-/, ''),
      quantity: item.quantity,
      ...(parsePurchaseInputs(item.purchaseInputs)
        ? { purchaseInputs: parsePurchaseInputs(item.purchaseInputs) }
        : {}),
    }));
    return {
      data: await runtime.payments!.websiteQuote(customerId, items as never, body.discountCode),
      requestId: request.id,
    };
  }
  @Post()
  async create(
    @Body()
    body: {
      productId?: string;
      productToken?: string;
      idempotencyKey?: string;
      checkoutKey?: string;
      quantity?: number;
      quoteToken?: string;
      purchaseInputs?: unknown;
      discountCode?: string;
    },
    @Req() request: FastifyRequest,
  ) {
    const runtime = runtimeOrFail(this.runtime);
    const customerId = await runtime.customerIdForSubject(this.identity.subject(request));
    const key = body.idempotencyKey ?? body.checkoutKey ?? 'default';
    const data = body.productId
      ? await runtime.payments!.websiteCheckout(
          customerId,
          body.productId.replace(/^product-/i, ''),
          key,
          body.quantity ?? 1,
          body.quoteToken,
          parsePurchaseInputs(body.purchaseInputs),
          body.discountCode,
        )
      : await runtime.payments!.checkout(
          body.productToken ?? '',
          `website:${customerId}`,
          key,
          body.quantity ?? 1,
          undefined,
          customerId,
          undefined,
          parsePurchaseInputs(body.purchaseInputs),
          body.discountCode,
        );
    return { data, requestId: request.id };
  }
  @Get(':token')
  async status(@Param('token') token: string, @Req() request: FastifyRequest) {
    const runtime = runtimeOrFail(this.runtime);
    return {
      data: await runtime.payments!.websiteStatusForCustomer(
        token,
        await runtime.customerIdForSubject(this.identity.subject(request)),
      ),
      requestId: request.id,
    };
  }
}
