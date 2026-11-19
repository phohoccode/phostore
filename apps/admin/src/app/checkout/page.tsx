import React from 'react';
import type { Metadata } from 'next';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { CheckoutView } from '@/components/checkout/checkout-view';
import { NotificationsProvider, Toaster } from '@/lib/notifications';

export const metadata: Metadata = {
  title: 'Xác nhận đơn hàng & Thanh toán | PhoStore',
  description: 'Khởi tạo cổng thanh toán payOS VietQR an toàn, tự động cho bản quyền số tại PhoStore.',
};

export default function CheckoutPage() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1">
        <NotificationsProvider>
          <Toaster />
          <CheckoutView />
        </NotificationsProvider>
      </main>
      <StorefrontFooter />
    </div>
  );
}
