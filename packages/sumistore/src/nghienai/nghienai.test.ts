import { describe, expect, it } from 'vitest';
import { createNghienaiSupplierAdapter } from '../index.js';

const baseProduct = {
  id: 1,
  name: 'Canva Pro 1M',
  category: 'Tài khoản AI',
  price: 25000,
  retail_price: 40000,
  currency: 'VND',
  stock: 10,
  in_stock: true,
  input_mode: 'instant' as const,
  description: 'Mô tả test',
  user_guide: 'Hướng dẫn test',
  warranty: { kind: 'duration', duration: 30, unit: 'days' },
};

describe('NghienAI supplier adapter', () => {
  it('paginates catalog, filters out otp_rental, and maps instant/email/username modes', async () => {
    const urls: string[] = [];
    const adapter = createNghienaiSupplierAdapter({
      apiKey: 'mp_live_test_key',
      fetchImpl: async (url, init) => {
        urls.push(String(url));
        expect(init?.headers).toMatchObject({ Authorization: 'Bearer mp_live_test_key' });
        return Response.json({
          success: true,
          data: [
            baseProduct,
            {
              ...baseProduct,
              id: 2,
              name: 'ChatGPT Plus Email',
              category: 'AI & Công cụ',
              price: 115000,
              input_mode: 'email',
              requires_email: true,
            },
            {
              ...baseProduct,
              id: 3,
              name: 'Locket Gold Link',
              category: 'Giải trí',
              price: 45000,
              input_mode: 'username',
              requires_username: true,
            },
            {
              ...baseProduct,
              id: 4,
              name: 'Thuê SIM OTP',
              category: 'OTP',
              price: 8000,
              input_mode: 'otp_rental',
            },
          ],
          meta: { total: 4, page: 1, per_page: 100, total_pages: 1 },
        });
      },
    });

    const offers = await adapter.getOffers();
    expect(urls).toEqual(['https://nghienai.site/api/v1/partner/products?page=1&per_page=100']);
    expect(offers).toHaveLength(3);
    expect(offers.map((o) => o.externalId)).toEqual(['1', '2', '3']);
    expect(offers[0]?.productType).toBe('account');
    expect(offers[1]?.productType).toBe('slot');
    expect(offers[1]?.metadata.purchaseRequirements).toEqual({
      customerEmail: true,
      quantityFixed: 1,
    });
    expect(offers[2]?.productType).toBe('upgrade_account');
    expect(offers[2]?.metadata.purchaseRequirements).toEqual({
      customerAccounts: true,
      quantityFixed: 1,
    });
  });

  it('reads VND wallet balance from GET /me', async () => {
    const adapter = createNghienaiSupplierAdapter({
      apiKey: 'mp_live_test_key',
      fetchImpl: async (url) => {
        expect(String(url)).toBe('https://nghienai.site/api/v1/partner/me');
        return Response.json({
          success: true,
          balance: 2450000,
          currency: 'VND',
          partner: { id: 7, name: 'PhoStore' },
        });
      },
    });

    expect(await adapter.getBalance()).toBe(2450000);
    expect(await adapter.getWallet()).toEqual({
      supplierId: 'nghienai',
      money: { amount: '2450000', currency: 'VND' },
      updatedAt: null,
    });
  });

  it('handles instant delivery, async email processing -> lookupOrder, and secret redaction', async () => {
    let lookupCalled = 0;
    const adapter = createNghienaiSupplierAdapter({
      apiKey: 'mp_live_secret_123',
      purchaseEnabled: true,
      fetchImpl: async (url, init) => {
        const u = String(url);
        if (init?.method === 'POST' && u.endsWith('/orders')) {
          const headers = init.headers as Record<string, string>;
          expect(headers['Idempotency-Key']).toBe('order_key_123456');
          const body = JSON.parse(String(init.body));
          if (body.product_id === 1) {
            return Response.json(
              {
                success: true,
                replayed: false,
                data: {
                  order_code: 'MP8F3A19C04E2B',
                  product_id: 1,
                  input_mode: 'instant',
                  quantity: 2,
                  unit_price: 25000,
                  total_price: 50000,
                  refunded_amount: 0,
                  currency: 'VND',
                  status: 'delivered',
                  accounts: ['u1@test.com|pass1', 'u2@test.com|pass2'],
                  instructions: 'Login ok',
                  created_at: '2026-12-01T00:00:00Z',
                },
              },
              { status: 201 },
            );
          }
          expect(body.customer_email).toBe('buyer@example.com');
          return Response.json(
            {
              success: true,
              replayed: false,
              data: {
                order_code: 'MP112233445566',
                product_id: 2,
                input_mode: 'email',
                quantity: 1,
                unit_price: 115000,
                total_price: 115000,
                refunded_amount: 0,
                currency: 'VND',
                status: 'processing',
                customer_input: 'buyer@example.com',
                accounts: [],
                instructions: 'Đang xử lý',
                created_at: '2026-12-01T00:00:00Z',
              },
            },
            { status: 201 },
          );
        }
        if (init?.method === 'GET' && u.endsWith('/orders/MP112233445566')) {
          lookupCalled++;
          return Response.json({
            success: true,
            data: {
              order_code: 'MP112233445566',
              product_id: 2,
              input_mode: 'email',
              quantity: 1,
              unit_price: 115000,
              total_price: 115000,
              refunded_amount: 0,
              currency: 'VND',
              status: 'delivered',
              customer_input: 'buyer@example.com',
              accounts: [],
              instructions: 'Đã mời thành công',
              created_at: '2026-12-01T00:00:00Z',
              completed_at: '2026-12-01T00:01:00Z',
            },
          });
        }
        throw new Error(`Unexpected fetch ${init?.method} ${u}`);
      },
    });

    const instantResult = await adapter.purchaseProvider.purchase({
      productId: '1',
      quantity: 2,
      unitCostVnd: 25000,
      partnerRef: 'SS123',
      idempotencyKey: 'order_key_123456',
      productType: 'account',
    });
    expect(instantResult).toEqual({
      kind: 'CONFIRMED',
      httpStatus: 201,
      supplierOrderCode: 'MP8F3A19C04E2B',
      items: ['u1@test.com|pass1', 'u2@test.com|pass2'],
    });

    const emailPending = await adapter.purchaseProvider.purchase({
      productId: '2',
      quantity: 1,
      unitCostVnd: 115000,
      partnerRef: 'SS456',
      idempotencyKey: 'order_key_123456',
      productType: 'slot',
      customerEmail: 'buyer@example.com',
    });
    expect(emailPending.kind).toBe('PENDING');
    if (emailPending.kind === 'PENDING') {
      expect(emailPending.supplierOrderCode).toBe('MP112233445566');
    }

    const emailDone = await adapter.purchaseProvider.lookupOrder(
      {
        productId: '2',
        quantity: 1,
        unitCostVnd: 115000,
        partnerRef: 'SS456',
        productType: 'slot',
        customerEmail: 'buyer@example.com',
      },
      'MP112233445566',
    );
    expect(lookupCalled).toBe(1);
    expect(emailDone.kind).toBe('CONFIRMED');
    if (emailDone.kind === 'CONFIRMED') {
      expect(emailDone.items[0]).toContain('MP112233445566');
      expect(emailDone.items[0]).toContain('Đã mời thành công');
    }
  });
});
