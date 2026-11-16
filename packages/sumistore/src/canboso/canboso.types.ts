export type CanbosoProductType = 'account' | 'slot' | 'upgrade_account';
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
  quantity: number | null;
  paymentCurrency: string | null;
  paymentAmount: string | null;
  fulfillmentStatus: string | null;
  autoCompleted: boolean | null;
  deliveryPresent: boolean;
  delivery: null;
  customerDeliveryCompleted: false;
}>;
