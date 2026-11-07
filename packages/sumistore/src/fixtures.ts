/** Observed Partner v1 shape; every value below is synthetic. Test-only imports. */
export const fixtureProduct = {
  product_id: 'p_synthetic',
  name: 'Sản phẩm kiểm thử',
  currency: 'VND',
  price: 10000,
  stock: 5,
  is_available: true,
  category: { id: 42, name: 'Danh mục kiểm thử' },
  price_original: 12000,
  price_formatted: 'synthetic',
  delivery_format: 'synthetic',
  max_purchase_quantity: 5,
  warranty_hours: 24,
  wholesale_pricing: [],
};
export const fixturePage = (
  products: unknown[] = [fixtureProduct],
  page = 1,
  total = products.length,
  limit = 2,
) => ({
  success: true,
  code: 'SYNTHETIC_OK',
  message: 'synthetic',
  data: products,
  page,
  limit,
  total,
  count: products.length,
});
export const fixtureCategories = {
  success: true,
  code: 'SYNTHETIC_OK',
  count: 1,
  data: [{ id: 42, name: 'Danh mục kiểm thử', product_count: 1 }],
};
export const fixtureBalance = {
  success: true,
  code: 'PARTNER_BALANCE_OK',
  data: { balance: 5000, currency: 'VND', telegram_id: 0, username: 'REDACTED_SYNTHETIC' },
};
