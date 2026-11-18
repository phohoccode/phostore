export type DiscountCodeInput = {
  code: string;
  discountType: 'PERCENT' | 'FIXED_VND';
  discountValue: number;
  maxDiscountVnd?: number | null;
  minOrderVnd?: number;
  startsAt: string;
  expiresAt?: string | null;
  isActive?: boolean;
  visibility?: 'PUBLIC' | 'PRIVATE';
  scope?: 'ALL' | 'PRODUCTS' | 'CATEGORIES';
  scopeIds?: string[];
  totalUsageLimit?: number | null;
  perCustomerLimit?: number | null;
};
export type AdminDiscountCode = Required<DiscountCodeInput> & {
  id: string;
  revision: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  usage: { reserved: number; redeemed: number; released: number };
};
export type DiscountListQuery = {
  page?: number | undefined;
  limit?: number | undefined;
  visibility?: 'PUBLIC' | 'PRIVATE' | undefined;
  active?: 'true' | 'false' | undefined;
};
export type DiscountPage = {
  items: AdminDiscountCode[];
  page: number;
  limit: number;
  total: number;
};
export type PublicDiscount = Pick<
  AdminDiscountCode,
  | 'code'
  | 'discountType'
  | 'discountValue'
  | 'maxDiscountVnd'
  | 'minOrderVnd'
  | 'startsAt'
  | 'expiresAt'
  | 'scope'
  | 'scopeIds'
>;
