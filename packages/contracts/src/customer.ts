export type CustomerStockLabel = 'AVAILABLE' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
export type CustomerCategory = { id: string; name: string; productCount: number };
export type CustomerProduct = {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  priceVnd: number | null;
  stockLabel: CustomerStockLabel;
  canPreview: boolean;
  quantityMax: number;
  availableStock?: number | null;
  version?: number;
};
export type CustomerProductPage = {
  items: CustomerProduct[];
  page: number;
  pageSize: number;
  total: number;
  hasNext: boolean;
  categoryId: string | null;
};
export type CustomerOrder = {
  publicCode: string;
  productTitle: string;
  quantity: number;
  amountVnd: number;
  state: 'PENDING_PAYMENT' | 'PAID' | 'PROCESSING' | 'DELIVERED' | 'EXPIRED' | 'ATTENTION';
  createdAt: string;
};
export type CustomerPreview = {
  productId: string;
  title: string;
  quantity: number;
  unitPriceVnd: number;
  totalVnd: number;
  paymentEnabled: false;
};
