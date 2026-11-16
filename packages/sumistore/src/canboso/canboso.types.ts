export type CanbosoProductType = 'account' | 'slot' | 'upgrade_account';
export const CANBOSO_KNOWN_PRODUCT_TYPES = ['account', 'slot', 'upgrade_account'] as const;
export type CanbosoRawProductType = string;
export type CanbosoPurchaseStatus = 'completed' | 'paid' | 'processing' | 'failed' | 'unknown';
export type CanbosoPurchaseRequirements = Readonly<{
  customerEmail?: boolean | undefined;
  customerAccounts?: boolean | undefined;
  slotMonths?: boolean | undefined;
  quantityFixed?: number | undefined;
  allowedMonths?: readonly number[] | undefined;
}>;
export type CanbosoPurchaseRequest = Readonly<{
  key: string;
  product_id: string;
  quantity?: number;
  customer_email?: string;
  customer_accounts?: readonly string[];
  slot_months?: number;
}>;
export type CanbosoPurchaseContract = Readonly<{
  idempotencyKey: string;
  payload: CanbosoPurchaseRequest;
}>;
export type CanbosoPurchaseOutcome = Readonly<{
  supplierOrderId: string | null;
  status: CanbosoPurchaseStatus;
  productId: string | null;
  productType: CanbosoProductType | null;
  rawProductType: string;
  purchaseSupported: boolean;
  supplierPurchaseAccepted: true;
  quantity: number | null;
  bonusQuantity: number;
  finalQuantity: number;
  slotMonths?: number;
  paymentCurrency: string | null;
  paymentAmount: string | null;
  payment: Readonly<{
    amount: string;
    currency: string;
    originalAmount: string;
    discountAmount: string;
    discountPercent: number;
    balance: string;
  }>;
  fulfillmentStatus: string | null;
  autoCompleted: boolean | null;
  deliveryPresent: boolean;
  deliverableHandoff: Readonly<{
    source: 'purchase_response';
    credentialCount: number;
    requiresEncryption: true;
  }> | null;
  delivery: null;
  customerDeliveryCompleted: false;
}>;
