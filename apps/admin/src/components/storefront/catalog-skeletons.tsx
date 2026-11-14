'use client';

import React from 'react';
import Link from 'next/link';
import {
  Package,
  ArrowRight,
  ShieldCheck,
  Tag,
  Search,
  Sparkles,
  ShoppingBag,
  Send,
  Zap,
  Info,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Calendar,
} from 'lucide-react';

/**
 * Skeleton cho từng thẻ sản phẩm đơn lẻ (Đồng bộ 1:1 layout ProductCard)
 */
export function ProductCardSkeleton() {
  return (
    <article className="group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-subtle">
      {/* 1. Full-Bleed Thumbnail Skeleton (0 padding with card border) */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 border-b border-slate-100 flex items-center justify-center shrink-0">
        <div className="flex flex-col items-center justify-center text-slate-300">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-200/80 animate-pulse" />
        </div>

        {/* Badges Skeleton */}
        <div className="absolute top-3 left-3 z-10">
          <div className="h-5 w-20 rounded-full bg-slate-200/80 animate-pulse" />
        </div>
        <div className="absolute top-3 right-3 z-10">
          <div className="h-5 w-18 rounded-full bg-slate-200/80 animate-pulse" />
        </div>
      </div>

      {/* 2. Content Body Skeleton (Padding applied strictly here) */}
      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div className="space-y-1.5">
          <div className="space-y-1.5 animate-pulse">
            <div className="h-5 w-4/5 rounded bg-slate-200" />
            <div className="h-5 w-3/5 rounded bg-slate-200" />
          </div>

          <div className="pt-1 space-y-1 animate-pulse">
            <div className="h-3 w-full rounded bg-slate-100" />
            <div className="h-3 w-4/5 rounded bg-slate-100" />
          </div>
        </div>

        {/* Footer: Static Labels + Dynamic Price Skeleton */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-end justify-between gap-3 relative z-10">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-slate-400 block mb-0.5">
              Giá niêm yết
            </span>
            <div className="h-6 w-24 rounded bg-slate-200 animate-pulse" />
          </div>

          <div
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-1.5 text-xs font-semibold text-slate-400 shadow-2xs shrink-0"
            aria-hidden="true"
          >
            <span>Chi tiết</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-300" />
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * Skeleton cho lưới danh sách sản phẩm
 */
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}

/**
 * Skeleton cho trang danh mục sản phẩm (/products)
 * Giữ nguyên Header, Breadcrumb, Search Bar và chỉ hiển thị loading ở category tabs & product grid
 */
export function CatalogPageSkeleton() {
  return (
    <div className="space-y-8">
      {/* 1. Header & Breadcrumb - 100% Static Real UI */}
      <div>
        <div className="flex items-center gap-2 mb-2 text-xs text-slate-500">
          <Link href="/" className="hover:text-slate-800 transition">
            Trang chủ
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-brand-600 font-semibold">Cửa hàng sản phẩm</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Danh mục sản phẩm số & Công cụ
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-500">
          Khám phá toàn bộ phần mềm bản quyền, tài khoản developer và công cụ lập trình chính hãng.
        </p>
      </div>

      {/* 2. Filters Bar: Real Static Controls + Dynamic Category Pills Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-subtle space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Static Search Input UI */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              readOnly
              placeholder="Tìm kiếm theo tên sản phẩm, công cụ, bản quyền..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-4 py-2 text-xs text-slate-400 placeholder:text-slate-400 cursor-not-allowed"
            />
          </div>

          {/* Static Sort & Availability Dropdowns UI */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 shadow-2xs">
              <span className="text-slate-400">Kho:</span>
              <span className="font-medium text-slate-700">Tất cả</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 shadow-2xs">
              <span className="text-slate-400">Sắp xếp:</span>
              <span className="font-medium text-slate-700">Mới nhất</span>
            </div>
          </div>
        </div>

        {/* Category Pills: Static All Tag + Dynamic Skeleton Tags */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
          <span className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white shadow-2xs whitespace-nowrap">
            Tất cả
          </span>
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-7 w-24 rounded-lg bg-slate-200 animate-pulse shrink-0"
            />
          ))}
        </div>
      </div>

      {/* 3. Products Grid Skeleton */}
      <ProductGridSkeleton count={8} />
    </div>
  );
}

/**
 * Skeleton cho trang chi tiết sản phẩm (/products/[slug])
 * Giữ nguyên Breadcrumb tĩnh, Khung thông tin mua hàng, Button Telegram và chỉ pulse dữ liệu động
 */
export function ProductDetailSkeleton() {
  return (
    <div className="space-y-6 sm:space-y-8 font-sans">
      {/* Breadcrumb Navigation - Compact */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 overflow-x-auto scrollbar-none py-1">
        <Link href="/" className="hover:text-slate-800 transition shrink-0">
          Trang chủ
        </Link>
        <span className="text-slate-300">/</span>
        <Link href="/products" className="hover:text-slate-800 transition shrink-0">
          Sản phẩm
        </Link>
        <span className="text-slate-300">/</span>
        <div className="h-4 w-32 rounded bg-slate-200 animate-pulse shrink-0" />
      </nav>

      {/* Primary Product Detail - Responsive 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-12 items-start">
        {/* Left Column: Visual Asset Display (Compact Mobile Height 180-220px) */}
        <div className="lg:col-span-5 w-full">
          <div className="relative w-full aspect-[16/10] sm:aspect-[16/9] lg:aspect-square max-h-[220px] sm:max-h-[280px] lg:max-h-none rounded-2xl overflow-hidden bg-slate-100 border border-slate-200/80 shadow-2xs flex items-center justify-center">
            <div className="flex flex-col items-center justify-center text-slate-300">
              <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl bg-slate-200/80 animate-pulse mb-2" />
              <div className="h-3 w-20 rounded bg-slate-200/80 animate-pulse" />
            </div>

            {/* Badges Skeleton */}
            <div className="absolute top-2.5 left-2.5 z-10">
              <div className="h-5 w-20 rounded-full bg-slate-200/90 animate-pulse" />
            </div>
            <div className="absolute top-2.5 right-2.5 z-10">
              <div className="h-5 w-18 rounded-full bg-slate-200/90 animate-pulse" />
            </div>
          </div>
        </div>

        {/* Right Column: Title, Pricing & Details */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-4 sm:space-y-6">
          <div>
            <div className="flex items-center gap-2 mb-1.5 animate-pulse">
              <div className="h-3.5 w-20 rounded bg-slate-200" />
              <span className="text-slate-300">•</span>
              <div className="h-3.5 w-28 rounded bg-slate-200" />
            </div>

            <div className="space-y-2 animate-pulse">
              <div className="h-7 w-4/5 rounded bg-slate-200" />
              <div className="h-7 w-3/5 rounded bg-slate-200" />
            </div>

            {/* Price Row Skeleton */}
            <div className="mt-3 pb-3 border-b border-slate-100 flex items-baseline justify-between gap-2">
              <div>
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider block">
                  Giá niêm yết
                </span>
                <div className="mt-1 h-8 w-36 rounded bg-slate-200 animate-pulse" />
              </div>

              <div className="h-6 w-24 rounded-full bg-slate-200 animate-pulse" />
            </div>

            {/* Description Skeleton */}
            <div className="mt-3 space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Mô tả sản phẩm
              </h3>
              <div className="space-y-1.5 pt-1 animate-pulse">
                <div className="h-3.5 w-full rounded bg-slate-200" />
                <div className="h-3.5 w-5/6 rounded bg-slate-200" />
                <div className="h-3.5 w-4/6 rounded bg-slate-200" />
              </div>
            </div>
          </div>

          {/* Stepper & Actions Skeleton */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
              <div className="flex items-center gap-2.5 sm:contents">
                <div className="h-11 w-32 rounded-xl bg-slate-100 border border-slate-200 shrink-0 animate-pulse" />
                <div className="h-11 flex-1 sm:w-36 rounded-xl bg-slate-100 border border-slate-200 animate-pulse" />
              </div>
              <div className="h-11 w-full sm:flex-1 rounded-xl bg-slate-200 animate-pulse" />
            </div>
          </div>
        </div>
      </div>

      {/* Guides Section Skeleton */}
      <div className="border-t border-slate-200/80 pt-6 sm:pt-8 space-y-5 sm:space-y-6">
        <div>
          <div className="flex items-center gap-2 mb-2 text-slate-900">
            <FileText className="h-4 w-4 text-brand-600" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Hướng dẫn kích hoạt & sử dụng
            </h3>
          </div>
          <div className="pl-4 sm:pl-6 border-l-2 border-slate-200 space-y-1.5 animate-pulse">
            <div className="h-3.5 w-3/4 rounded bg-slate-200" />
            <div className="h-3.5 w-1/2 rounded bg-slate-200" />
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2 mb-2 text-slate-900">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Chính sách bảo hành & hỗ trợ
            </h3>
          </div>
          <div className="pl-4 sm:pl-6 border-l-2 border-slate-200 space-y-1.5 animate-pulse">
            <div className="h-3.5 w-4/5 rounded bg-slate-200" />
            <div className="h-3.5 w-2/3 rounded bg-slate-200" />
          </div>
        </div>
      </div>

      {/* Metadata Skeleton */}
      <div className="border-t border-slate-200/80 pt-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-3.5 w-3.5 text-slate-400" />
          <span>Đồng bộ gần nhất từ hệ thống:</span>
          <div className="h-3.5 w-32 rounded bg-slate-200 animate-pulse" />
        </div>
        <div className="text-[11px] text-slate-400 flex items-center gap-1">
          <span>Mã dữ liệu công khai:</span>
          <div className="h-3 w-40 rounded bg-slate-100 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang chủ (/ - Home)
 * Giữ nguyên 100% Hero Banner tĩnh, Value Pillars và chỉ pulse ở phần category tabs & product grid
 */
export function HomePageSkeleton() {
  return (
    <main className="flex-1">
      {/* 1. Hero Section - 100% Static Real UI */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-white py-16 sm:py-24">
        {/* Subtle background glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-brand-500/10 blur-[100px] rounded-full pointer-events-none" />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50/70 px-3 py-1 text-xs font-semibold text-brand-700 shadow-2xs">
            <Sparkles className="h-3.5 w-3.5 text-brand-600" />
            <span>Nền tảng sản phẩm số chính hãng cho Developer</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 max-w-3xl mx-auto leading-tight sm:leading-[1.15]">
            Công cụ lập trình & Tài nguyên bản quyền cho nhà phát triển
          </h1>

          <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Phân phối bản quyền phần mềm, tài khoản dịch vụ AI và công cụ dev chính hãng. Quản lý
            đơn hàng hợp nhất và bàn giao tức thì qua Website & Telegram Bot.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <Link
              href="/products"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-600 transition active:scale-95"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Khám phá sản phẩm</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <Link
              href="/account/orders"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
            >
              <span>Tra cứu đơn hàng</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Featured Products & Categories Section */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
          {/* Category Quick Tabs with static prefix and pulsing pills */}
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
              <span className="font-semibold text-slate-400 uppercase tracking-wider text-[11px] mr-1 hidden sm:inline">
                Danh mục:
              </span>
              <span className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white shadow-2xs whitespace-nowrap">
                Tất cả danh mục
              </span>
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-7 w-24 rounded-lg bg-slate-200 animate-pulse shrink-0"
                />
              ))}
            </div>
          </div>

          {/* Products Grid Header */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
                Sản phẩm nổi bật & Mới nhất
              </h2>
            </div>
            <Link
              href="/products"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
            >
              <span>Xem tất cả</span>
              <ArrowRight className="h-3 w-3 text-slate-400" />
            </Link>
          </div>

          {/* Products Grid Skeleton */}
          <ProductGridSkeleton count={8} />
        </div>
      </section>

      {/* 3. Value Pillars / Guarantees - 100% Static Real UI */}
      <section className="border-t border-slate-200/80 bg-white py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-600">
              Lợi thế nền tảng
            </h3>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
              Cam kết chất lượng dịch vụ PhoStore
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-6 space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Bản quyền chính hãng</h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Toàn bộ tài nguyên và công cụ lập trình đều được kích hoạt chính thống, kèm chính
                sách bảo hành rõ ràng.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-6 space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <Zap className="h-6 w-6" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Bàn giao số an toàn</h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Thông tin bản quyền và gói tệp tin bàn giao (.ZIP) được cấp phát bảo mật trực tiếp
                trên tài khoản khách hàng.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-6 space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                <Send className="h-6 w-6" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Hỗ trợ Telegram 24/7</h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Đội ngũ kỹ thuật hỗ trợ trực tiếp và đồng bộ thông báo tiến độ đơn hàng nhanh chóng
                qua Telegram Bot.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
