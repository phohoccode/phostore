import React from 'react';
import type { Metadata } from 'next';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { CheckoutPaymentView } from '@/components/checkout/checkout-payment-view';

interface CheckoutPaymentPageProps {
  params: Promise<{ token: string }>;
}

export async function generateMetadata({ params }: CheckoutPaymentPageProps): Promise<Metadata> {
  return {
    title: `Thanh toán đơn hàng | PhoStore`,
    description:
      'Quét mã VietQR chuyển khoản ngân hàng tự động qua payOS cho đơn hàng tại PhoStore.',
  };
}

export default async function CheckoutPaymentPage({ params }: CheckoutPaymentPageProps) {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1">
        <CheckoutPaymentView token={(await params).token} />
      </main>
      <StorefrontFooter />
    </div>
  );
}
