import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Zap,
  Terminal,
  Lock,
  Package,
  Layers,
  Send,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { ProductCard } from '@/components/storefront/product-card';
import { HeroTypewriter } from '@/components/storefront/hero-typewriter';
import { MagicDotBackground } from '@/components/storefront/magic-dot-background';
import { CatalogAutoRefresh } from '@/components/storefront/catalog-auto-refresh';
import { serverFetchPublicCatalog } from '@/lib/server/catalog-api';
import type { PublicCatalogHome } from '@/lib/catalog-client';
import { StatusBadge } from '@/components/Badge';

// Catalog data comes from the runtime API, which is unavailable during image/CI builds.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'PhoStore — Cửa hàng sản phẩm số & Công cụ cho Developer',
  description:
    'Nền tảng phân phối tài nguyên bản quyền số, công cụ lập trình và tài khoản dịch vụ chính hãng dành riêng cho Developer. Đồng bộ hóa đơn hàng đa kênh qua Telegram và Website.',
  openGraph: {
    title: 'PhoStore — Cửa hàng sản phẩm số & Công cụ cho Developer',
    description:
      'Nền tảng phân phối tài nguyên bản quyền số, công cụ lập trình và tài khoản dịch vụ chính hãng dành riêng cho Developer.',
    type: 'website',
  },
};

export default async function CustomerHomePage() {
  const homeData = await serverFetchPublicCatalog<PublicCatalogHome>('home');
  if (!homeData) throw new Error('CATALOG_API_UNAVAILABLE');
  const categories = homeData.categories;
  const products = homeData.products.items;

  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CatalogAutoRefresh />
      <CustomerHeader />

      <main className="flex-1">
        {/* 1. Hero Section */}
        <section className="relative overflow-hidden border-b border-slate-200/80 bg-white py-12 sm:py-20 lg:py-24">
          <MagicDotBackground preset="hero" surface="light" />
          {/* Subtle background glow */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-brand-500/10 blur-[100px] rounded-none pointer-events-none" />

          <div className="relative z-[1] mx-auto max-w-7xl px-4 sm:px-6 text-center space-y-6">
            <StatusBadge tone="brand" icon={<Sparkles className="h-3.5 w-3.5 text-brand-600" />}>
              Khám phá thế giới công nghệ số
            </StatusBadge>

            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 max-w-3xl mx-auto leading-tight sm:leading-[1.15]">
              {/* Screen reader & SEO announcement: full text in HTML SSR */}
              <span className="sr-only">Tài khoản AI, Phần mềm & Công cụ số</span>

              {/* Visual typography with balanced natural wrapping and full-heading looping typewriter effect */}
              <span aria-hidden="true">
                <HeroTypewriter
                  speed={45}
                  deleteSpeed={20}
                  pauseDelay={1800}
                  startDelay={350}
                  loop={true}
                  highlightClassName="text-brand-600"
                  cursorClassName="bg-brand-500"
                />
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
              Khám phá các tài khoản AI, phần mềm và công cụ hỗ trợ học tập, làm việc, lập trình.
              Đặt hàng nhanh chóng, thanh toán tiện lợi và nhận sản phẩm tự động.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
              <Link
                href="/products"
                className="control-large inline-flex items-center justify-center gap-2 bg-brand-500 px-6 text-sm font-semibold text-white hover:bg-brand-600 transition"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>Khám phá sản phẩm</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <Link
                href="/account/orders"
                className="control-large inline-flex items-center justify-center gap-2 border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <span>Tra cứu đơn hàng</span>
              </Link>
            </div>
          </div>
        </section>

        {/* 2. Featured Products & Categories Section */}
        <section className="relative overflow-hidden bg-surface-bg py-12 sm:py-16">
          <MagicDotBackground preset="section" surface="light" />
          <div className="relative z-[1] mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
            {/* Category Quick Tabs */}
            {categories.length > 0 && (
              <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-none overscroll-x-contain pb-0.5 text-xs min-w-0 flex-1">
                  <span className="font-semibold text-slate-400 uppercase tracking-wider text-[11px] mr-1 hidden sm:inline whitespace-nowrap">
                    Danh mục:
                  </span>
                  <Link
                    href="/products"
                    className="control-compact catalog-category-chip"
                    data-active="true"
                  >
                    Tất cả danh mục
                  </Link>
                  {categories.map((cat) => (
                    <Link
                      key={cat.id || cat.slug}
                      href={`/products?category=${encodeURIComponent(cat.slug)}`}
                      className="control-compact catalog-category-chip"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>

                <Link
                  href="/products"
                  className="hidden md:inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 transition shrink-0"
                >
                  <span>Xem danh mục đầy đủ</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}

            {/* Products Grid Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
              <div className="min-w-0">
                <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
                  Sản phẩm nổi bật & Mới nhất
                </h2>
              </div>

              <Link
                href="/products"
                className="control inline-flex shrink-0 items-center gap-1 border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <span>Xem tất cả ({homeData.products.total})</span>
                <ArrowRight className="h-3 w-3 text-slate-400" />
              </Link>
            </div>

            {/* Products List */}
            {products.length === 0 ? (
              <div className="rounded-none border border-slate-200/90 bg-white p-12 text-center">
                <Package className="mx-auto h-12 w-12 text-slate-300" />
                <h3 className="mt-3 text-base font-bold text-slate-800">
                  Danh mục sản phẩm đang được cập nhật
                </h3>
                <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                  Các sản phẩm số và bản quyền chính hãng sẽ sớm được công bố trên PhoStore.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {products.map((product) => (
                  <ProductCard key={product.id || product.slug} product={product} />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 3. Value Pillars / Guarantees */}
        <section className="relative overflow-hidden border-t border-slate-200/80 bg-white py-12 sm:py-16">
          <MagicDotBackground preset="compact" surface="light" />
          <div className="relative z-[1] mx-auto max-w-7xl px-4 sm:px-6">
            <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-600">
                Lợi thế nền tảng
              </h3>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                Cam kết chất lượng dịch vụ PhoStore
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
              <div className="rounded-none border border-slate-200/80 bg-slate-50/60 p-6 space-y-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-none bg-emerald-100 text-emerald-700">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <h4 className="text-base font-bold text-slate-900">Bản quyền chính hãng</h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Toàn bộ tài nguyên và công cụ lập trình đều được kích hoạt chính thống, kèm chính
                  sách bảo hành rõ ràng.
                </p>
              </div>

              <div className="rounded-none border border-slate-200/80 bg-slate-50/60 p-6 space-y-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-none bg-blue-100 text-blue-700">
                  <Zap className="h-6 w-6" />
                </div>
                <h4 className="text-base font-bold text-slate-900">Bàn giao số an toàn</h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Thông tin bản quyền và gói tệp tin bàn giao (.ZIP) được cấp phát bảo mật trực tiếp
                  trên tài khoản khách hàng.
                </p>
              </div>

              <div className="rounded-none border border-slate-200/80 bg-slate-50/60 p-6 space-y-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-none bg-purple-100 text-purple-700">
                  <Send className="h-6 w-6" />
                </div>
                <h4 className="text-base font-bold text-slate-900">Hỗ trợ Telegram 24/7</h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Đội ngũ kỹ thuật hỗ trợ trực tiếp và đồng bộ thông báo tiến độ đơn hàng nhanh
                  chóng qua Telegram Bot.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <StorefrontFooter />
    </div>
  );
}
