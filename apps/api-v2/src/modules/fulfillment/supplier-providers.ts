import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { CanbosoDatabaseQuota } from '@sumistore/catalog';
import {
  CanbosoPurchaseProvider,
  CanbosoReadClient,
  LivePartnerPurchaseProvider,
  SumistoreClient,
  VuaviaClient,
  VuaviaPurchaseProvider,
  normalizePurchase,
  type PurchaseInput,
  type PurchaseResult,
  type CanbosoQuotaStore,
} from '@sumistore/sumistore';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { requireLiveSupplier } from './live-supplier-approval.js';
import type { PurchaseInputs } from '@sumistore/contracts';

export type NativePurchaseRequest = {
  supplierId: string;
  externalProductId: string;
  quantity: number;
  unitCostVnd: number;
  operationKey: string;
  productType: string;
  purchaseInputs?: PurchaseInputs | undefined;
  purchaseRequirements: Record<string, unknown>;
};
export type NativePurchaseResult =
  | { result: 'CONFIRMED'; providerReference: string; deliveryItems: string[] }
  | { result: 'PENDING'; providerReference?: string }
  | { result: 'FAILED'; reason: string }
  | { result: 'UNKNOWN'; reason: string };
export interface NativeSupplierPurchasePort {
  readonly supplierId: string;
  purchase(request: NativePurchaseRequest): Promise<NativePurchaseResult>;
}
type LookupResult = NativePurchaseResult | { result: 'NOT_FOUND' };

/** Deterministic local provider used only when V2 sandbox ownership is enabled. */
class SandboxSupplierPurchasePort implements NativeSupplierPurchasePort {
  constructor(readonly supplierId: string) {}
  async purchase(request: NativePurchaseRequest): Promise<NativePurchaseResult> {
    if (!Number.isSafeInteger(request.quantity) || request.quantity < 1 || request.quantity > 100)
      return { result: 'FAILED', reason: 'INVALID_QUANTITY' };
    if (!request.externalProductId)
      return { result: 'UNKNOWN', reason: 'PURCHASE_REQUIREMENTS_UNSUPPORTED' };
    const providerReference = `sandbox-${this.supplierId}-${randomUUID()}`;
    const deliveryItems = Array.from(
      { length: request.quantity },
      (_, index) => `V2-SANDBOX/${this.supplierId}/${request.externalProductId}/${index + 1}`,
    );
    return { result: 'CONFIRMED', providerReference, deliveryItems };
  }
}

function purchaseInput(request: NativePurchaseRequest): PurchaseInput {
  return {
    productId: request.externalProductId,
    quantity: request.quantity,
    partnerRef: request.operationKey.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100),
    unitCostVnd: request.unitCostVnd,
    productType: request.productType,
    purchaseRequirements: request.purchaseRequirements,
    ...request.purchaseInputs,
  };
}

function resultFor(result: PurchaseResult): NativePurchaseResult {
  if (result.kind === 'CONFIRMED')
    return {
      result: 'CONFIRMED',
      providerReference: result.supplierOrderCode,
      deliveryItems: result.items,
    };
  if (result.kind === 'DEFINITIVE_FAILURE') return { result: 'FAILED', reason: result.reason };
  if (result.kind === 'PENDING')
    return result.supplierOrderCode
      ? { result: 'PENDING', providerReference: result.supplierOrderCode }
      : { result: 'PENDING' };
  if (result.kind === 'AMBIGUOUS' && result.supplierOrderCode)
    return { result: 'PENDING', providerReference: result.supplierOrderCode };
  return { result: 'UNKNOWN', reason: result.reason };
}

class NativeSumistorePurchasePort implements NativeSupplierPurchasePort {
  readonly supplierId = 'sumistore';
  private readonly provider: LivePartnerPurchaseProvider;
  constructor(apiKey: string) {
    const client = new SumistoreClient({
      liveReadOnly: true,
      apiKey,
      maxRetries: 0,
      minIntervalMs: 600,
    });
    this.provider = new LivePartnerPurchaseProvider({ client, apiKey });
  }
  async purchase(request: NativePurchaseRequest) {
    return resultFor(await this.provider.purchase(purchaseInput(request)));
  }
  async lookup(request: NativePurchaseRequest): Promise<LookupResult> {
    const result = await this.lookupHistorical(purchaseInput(request));
    if (result.kind === 'NOT_FOUND') return { result: 'NOT_FOUND' };
    if (!('httpStatus' in result)) return { result: 'UNKNOWN', reason: 'SUPPLIER_LOOKUP_UNSUPPORTED' };
    return resultFor(result);
  }
  lookupHistorical(input: PurchaseInput) {
    return this.provider.findHistoricalPurchase(input);
  }
}

class NativeCanbosoPurchasePort implements NativeSupplierPurchasePort {
  readonly supplierId = 'canboso';
  private readonly provider: CanbosoPurchaseProvider;
  constructor(apiKey: string, quotaStore: CanbosoQuotaStore) {
    const client = new CanbosoReadClient({
      buyerKey: apiKey,
      readOnlyEnabled: true,
      maxRetries: 0,
      quotaStore,
    });
    this.provider = new CanbosoPurchaseProvider({
      buyerKey: apiKey,
      enabled: true,
      timeoutMs: client.requestTimeoutMs,
      maxBodyBytes: client.requestMaxBodyBytes,
      run: (call, signal) => client.runQuota(call, signal),
      penalize: (milliseconds) => client.penalizeQuota(milliseconds),
    });
  }
  async purchase(request: NativePurchaseRequest) {
    const input = purchaseInput(request);
    const key = `v2_${createHash('sha256').update(request.operationKey).digest('hex').slice(0, 32)}`;
    return resultFor(await this.provider.purchase({ ...input, idempotencyKey: key }));
  }
  normalizeHistorical(input: PurchaseInput, status: number, body: unknown) {
    return this.provider.normalizeEvidence(input, status, body);
  }
}

class NativeVuaviaPurchasePort implements NativeSupplierPurchasePort {
  readonly supplierId = 'vuavia';
  private readonly provider: VuaviaPurchaseProvider;
  constructor(apiKey: string, authorize?: () => Promise<boolean>) {
    const client = new VuaviaClient({ apiKey, maxRetries: 0 });
    this.provider = new VuaviaPurchaseProvider(client, {
      enabled: !!authorize,
      authorize: authorize ?? (async () => false),
      secret: apiKey,
    });
  }
  async purchase(request: NativePurchaseRequest) {
    return resultFor(await this.provider.purchase(purchaseInput(request)));
  }
  async lookup(request: NativePurchaseRequest, providerReference: string) {
    const result = resultFor(await this.lookupHistorical(purchaseInput(request), providerReference));
    if ('providerReference' in result && result.providerReference !== providerReference)
      return { result: 'UNKNOWN' as const, reason: 'SUPPLIER_REFERENCE_MISMATCH' };
    return result;
  }
  lookupHistorical(input: PurchaseInput, reference: string) {
    return this.provider.lookupOrder(input, reference);
  }
  normalizeHistorical(input: PurchaseInput, status: number, body: unknown) {
    return this.provider.normalizeEvidence(input, status, body);
  }
}

@Injectable()
export class NativeSupplierProviderRegistry {
  private readonly providers = new Map<string, NativeSupplierPurchasePort>();
  private readonly sumistoreLookup?: NativeSumistorePurchasePort;
  private readonly vuaviaLookup?: NativeVuaviaPurchasePort;
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(FulfillmentWriteDatabaseService) writer: FulfillmentWriteDatabaseService,
  ) {
    if (config.API_V2_SUPPLIER_LOOKUP_ENABLED && config.API_V2_SUMISTORE_PARTNER_API_KEY)
      this.sumistoreLookup = new NativeSumistorePurchasePort(config.API_V2_SUMISTORE_PARTNER_API_KEY);
    if (config.API_V2_SUPPLIER_LOOKUP_ENABLED && config.API_V2_VUAVIA_API_KEY)
      this.vuaviaLookup = new NativeVuaviaPurchasePort(config.API_V2_VUAVIA_API_KEY);
    if (config.API_V2_FULFILLMENT_SANDBOX_ENABLED) {
      for (const supplierId of ['sumistore', 'canboso', 'vuavia'])
        this.providers.set(supplierId, new SandboxSupplierPurchasePort(supplierId));
    }
    if (config.API_V2_FULFILLMENT_LIVE_ENABLED) {
      if (config.API_V2_SUMISTORE_PARTNER_API_KEY)
        this.providers.set(
          'sumistore',
          new NativeSumistorePurchasePort(config.API_V2_SUMISTORE_PARTNER_API_KEY),
        );
      if (config.API_V2_CANBOSO_BUYER_API_KEY)
        this.providers.set(
          'canboso',
          new NativeCanbosoPurchasePort(config.API_V2_CANBOSO_BUYER_API_KEY,
            new CanbosoDatabaseQuota((task) => writer.transaction(task))),
        );
      if (config.API_V2_VUAVIA_API_KEY)
        this.providers.set('vuavia', new NativeVuaviaPurchasePort(
          config.API_V2_VUAVIA_API_KEY,
          () => writer.transaction(async (db) => !!(await requireLiveSupplier(db, config, 'vuavia'))),
        ));
    }
  }
  require(supplierId: string) {
    const provider = this.providers.get(supplierId);
    if (!provider) throw new FulfillmentV2Error('SUPPLIER_CAPABILITY_UNAVAILABLE');
    return provider;
  }
  ids() {
    return [...this.providers.keys()].sort();
  }
  lookupIds() {
    return [this.sumistoreLookup?.supplierId, this.vuaviaLookup?.supplierId]
      .filter((id): id is string => id !== undefined);
  }
  lookup(request: NativePurchaseRequest, providerReference: string | null): Promise<LookupResult> {
    if (request.supplierId === 'sumistore' && this.sumistoreLookup)
      return this.sumistoreLookup.lookup(request);
    if (request.supplierId === 'vuavia' && this.vuaviaLookup && providerReference)
      return this.vuaviaLookup.lookup(request, providerReference);
    throw new FulfillmentV2Error('SUPPLIER_CAPABILITY_UNAVAILABLE');
  }

  normalizeHistorical(supplier: string, input: PurchaseInput, status: number, body: unknown) {
    if (supplier === 'sumistore') return normalizePurchase(input, status, body);
    const provider = this.providers.get(supplier) ?? this.vuaviaLookup;
    if ((supplier === 'canboso' && provider instanceof NativeCanbosoPurchasePort) ||
        (supplier === 'vuavia' && provider instanceof NativeVuaviaPurchasePort))
      return provider.normalizeHistorical(input, status, body);
    throw new FulfillmentV2Error('SUPPLIER_CAPABILITY_UNAVAILABLE');
  }

  lookupHistorical(supplier: string, input: PurchaseInput, reference: string | null) {
    if (supplier === 'sumistore' && this.sumistoreLookup)
      return this.sumistoreLookup.lookupHistorical(input);
    if (supplier === 'vuavia' && this.vuaviaLookup && reference)
      return this.vuaviaLookup.lookupHistorical(input, reference);
    throw new FulfillmentV2Error('SUPPLIER_CAPABILITY_UNAVAILABLE');
  }
}
