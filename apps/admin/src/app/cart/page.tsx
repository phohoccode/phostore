import React from 'react';
import type { Metadata } from 'next';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { CartView } from '@/components/checkout/cart-view';

export const metadata: Metadata = {
  title: 'Giỏ hàng | PhoStore Digital Goods',
  description: 'Quản lý giỏ hàng và xem báo giá bản quyền phần mềm, tài khoản số chính hãng tại PhoStore.',
};

export default function CartPage() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1">
        <CartView />
      </main>
      <StorefrontFooter />
    </div>
  );
}
