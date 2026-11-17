import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { PackageSearch, Home, ShoppingBag, ShieldCheck } from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export const metadata: Metadata = {
  title: 'Không tìm thấy sản phẩm | PhoStore',
  description: 'Sản phẩm bạn đang tìm kiếm không tồn tại hoặc đã ngừng kinh doanh trên PhoStore.',
};

export default function ProductNotFound() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />

      <main className="flex-1 flex items-center justify-center px-4 py-16 sm:py-24">
        <div className="max-w-md w-full text-center space-y-6 animate-fade-in">
          {/* Visual Icon Badge */}
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl bg-brand-50 border border-brand-200/80 text-brand-600 shadow-xs shadow-brand-500/10 mx-auto">
            <PackageSearch className="w-10 h-10 stroke-[1.6]" />
          </div>

          {/* Heading & Explanation */}
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
              <span>Lỗi 404</span>
              <span>•</span>
              <span>Sản phẩm không khả dụng</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Không tìm thấy sản phẩm
            </h1>
            <p className="text-sm text-slate-500 leading-relaxed max-w-sm mx-auto">
              Sản phẩm bạn đang tìm kiếm không tồn tại, đã hết hàng hoặc đã ngừng kinh doanh trên hệ thống PhoStore.
            </p>
          </div>

          {/* Action CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              href="/products"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-brand-500 hover:bg-brand-600 active:bg-brand-700 shadow-xs transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Xem tất cả sản phẩm</span>
            </Link>

            <Link
              href="/"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 shadow-2xs transition-colors cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Về trang chủ</span>
            </Link>
          </div>

          {/* Support hint */}
          <div className="pt-6 border-t border-slate-100 text-xs text-slate-400 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Cần trợ giúp tìm kiếm? Liên hệ hỗ trợ Telegram @phohoccode</span>
          </div>
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
