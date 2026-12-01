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
import { StatusBadge } from '@/components/Badge';

/**
 * Skeleton cho từng thẻ sản phẩm đơn lẻ (Đồng bộ 1:1 layout ProductCard)
 */
export function ProductCardSkeleton() {
  return (
    <article className="group relative flex h-full flex-col justify-between overflow-hidden rounded-none border border-slate-200/80 bg-white">
      {/* 1. Full-Bleed Thumbnail Skeleton (0 padding with card border) */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 border-b border-slate-100 flex items-center justify-center shrink-0">
        <div className="flex flex-col items-center justify-center text-slate-300">
          <div className="flex h-11 w-11 items-center justify-center rounded-none bg-slate-200/80 animate-pulse" />
        </div>

        {/* Badges Skeleton */}
        <div className="absolute top-3 left-3 z-10">
          <div className="skeleton-badge w-20 bg-slate-200/80 animate-pulse" />
        </div>
        <div className="absolute top-3 right-3 z-10">
          <div className="skeleton-badge w-[4.5rem] bg-slate-200/80 animate-pulse" />
        </div>
      </div>

      {/* 2. Content Body Skeleton (Padding applied strictly here) */}
      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div className="space-y-1.5">
          <div className="space-y-1.5 animate-pulse">
            <div className="h-5 w-4/5 rounded-none bg-slate-200" />
            <div className="h-5 w-3/5 rounded-none bg-slate-200" />
          </div>

          <div className="pt-1 space-y-1 animate-pulse">
            <div className="h-3 w-full rounded-none bg-slate-100" />
            <div className="h-3 w-4/5 rounded-none bg-slate-100" />
          </div>
        </div>

        {/* Footer: Static Labels + Dynamic Price Skeleton */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-end justify-between gap-3 relative z-10">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-slate-400 block mb-0.5">
              Giá niêm yết
            </span>
            <div className="h-6 w-24 rounded-none bg-slate-200 animate-pulse" />
            <div className="mt-1.5 h-3.5 w-28 rounded-none bg-slate-100 animate-pulse" />
          </div>

          <div
            className="control-compact gap-1.5 border border-slate-200/90 bg-slate-50/80 px-3.5 text-xs font-semibold text-slate-400 shrink-0"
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
      <div className="rounded-none border border-slate-200/90 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Static Search Input UI */}
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              readOnly
              placeholder="Tìm kiếm công cụ, phần mềm, tài nguyên..."
              className="form-field w-full border border-slate-200 bg-slate-50/70 px-3.5 pl-9 pr-[calc(var(--control-height)+0.25rem)] text-xs sm:text-sm text-slate-400 placeholder-slate-400 cursor-not-allowed"
            />
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          </div>

          {/* Static Sort & Availability Dropdowns UI */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="form-field flex items-center justify-between gap-1.5 border border-slate-200 bg-white px-3 text-xs text-slate-500 min-w-[165px] flex-1 sm:flex-initial">
              <span className="font-medium text-slate-700">Tất cả trạng thái</span>
            </div>
            <div className="form-field flex items-center justify-between gap-1.5 border border-slate-200 bg-white px-3 text-xs text-slate-500 min-w-[165px] flex-1 sm:flex-initial">
              <span className="font-medium text-slate-700">Mới nhất</span>
            </div>
          </div>
        </div>

        {/* Category Pills: Static All Tag + Dynamic Skeleton Tags */}
        <div className="border-t border-slate-100 pt-3 min-w-0">
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-none overscroll-x-contain pb-0.5 text-xs">
            <span className="text-[11px] whitespace-nowrap font-semibold text-slate-400 uppercase tracking-wider mr-1 hidden sm:inline">
              Danh mục:
            </span>
            <span className="control-compact catalog-category-chip" data-active="true">
              Tất cả
            </span>
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="control-compact w-24 bg-slate-200 animate-pulse shrink-0" />
            ))}
          </div>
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
    <div className="space-y-8 sm:space-y-12 font-sans">
      {/* Breadcrumb Navigation - Compact */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs text-slate-500 overflow-x-auto scrollbar-none py-1"
      >
        <Link href="/" className="hover:text-slate-800 transition shrink-0">
          Trang chủ
        </Link>
        <span className="text-slate-300">/</span>
        <Link href="/products" className="hover:text-slate-800 transition shrink-0">
          Sản phẩm
        </Link>
        <span className="text-slate-300">/</span>
        <div className="h-4 w-32 rounded-none bg-slate-200 animate-pulse shrink-0" />
      </nav>

      {/* Above The Fold Section: Gallery (Left ~45%) & Purchase Info (Right ~55%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-start">
        {/* Left Column: 16:10 Aspect Ratio Image Skeleton */}
        <div className="lg:col-span-5 w-full">
          <div className="relative w-full aspect-[16/10] rounded-none overflow-hidden bg-slate-50 border border-slate-200/80 flex items-center justify-center">
            <div className="flex flex-col items-center justify-center text-slate-300">
              <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-none bg-slate-200/80 animate-pulse mb-3" />
              <div className="h-3 w-24 rounded-none bg-slate-200/80 animate-pulse" />
            </div>
          </div>
        </div>

        {/* Right Column: Title, Pricing, Highlights & Purchase Actions */}
        <div className="lg:col-span-7 flex flex-col space-y-4 sm:space-y-5">
          {/* Category Classification Skeleton */}
          <div className="flex items-center gap-2 animate-pulse">
            <div className="h-3.5 w-24 rounded-none bg-slate-200" />
            <div className="h-4 w-16 rounded-none bg-slate-200" />
          </div>

          {/* Title Skeleton (2 lines) */}
          <div className="space-y-2 animate-pulse">
            <div className="h-7 sm:h-8 w-4/5 rounded-none bg-slate-200" />
            <div className="h-7 sm:h-8 w-3/5 rounded-none bg-slate-200" />
          </div>

          {/* Price Box Skeleton with Integrated Stock */}
          <div className="rounded-none bg-slate-50/80 border border-slate-100 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-4 animate-pulse">
            <div>
              <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider block">
                Giá niêm yết
              </span>
              <div className="mt-1 h-8 w-36 rounded-none bg-slate-200" />
              <div className="mt-1.5 h-3 w-64 max-w-full rounded-none bg-slate-200/70" />
            </div>
            <div className="h-6 w-28 rounded-none bg-slate-200 self-start sm:self-auto" />
          </div>

          {/* Trust Highlights Skeleton */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 py-3 border-y border-slate-100 animate-pulse">
            <div className="h-4 w-full rounded-none bg-slate-200" />
            <div className="h-4 w-full rounded-none bg-slate-200" />
            <div className="h-4 w-full rounded-none bg-slate-200" />
          </div>

          {/* Stepper & Actions Skeleton */}
          <div className="pt-1">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
              <div className="flex items-center gap-2.5 sm:contents">
                <div className="flex shrink-0 items-center rounded-[var(--control-radius)] bg-slate-100 ring-1 ring-inset ring-slate-200 animate-pulse">
                  <div className="control-segment-start" />
                  <div className="w-8" />
                  <div className="control-segment-end" />
                </div>
                <div className="control flex-1 sm:w-36 bg-slate-100 border border-slate-200 animate-pulse" />
              </div>
              <div className="control w-full sm:flex-1 bg-slate-200 animate-pulse" />
            </div>
          </div>
        </div>
      </div>

      {/* Product Description Skeleton */}
      <section className="border-t border-slate-200/80 pt-8 sm:pt-12">
        <div className="space-y-8 sm:space-y-10">
          <div className="border-b border-slate-100 pb-3 animate-pulse">
            <div className="h-6 w-48 rounded-none bg-slate-200 mb-1" />
            <div className="h-3.5 w-72 rounded-none bg-slate-200" />
          </div>

          <div className="space-y-3 animate-pulse">
            <div className="h-4 w-full rounded-none bg-slate-200" />
            <div className="h-4 w-11/12 rounded-none bg-slate-200" />
            <div className="h-4 w-4/5 rounded-none bg-slate-200" />
            <div className="h-4 w-5/6 rounded-none bg-slate-200" />
            <div className="h-20 w-full rounded-none bg-slate-100 border border-slate-200/60" />
            <div className="h-4 w-3/4 rounded-none bg-slate-200" />
          </div>

          {/* Guides Section Skeleton */}
          <div className="border-t border-slate-100 pt-6 space-y-5 sm:space-y-6">
            <div>
              <div className="flex items-center gap-2 mb-2 text-slate-900 animate-pulse">
                <div className="h-4 w-4 rounded-none bg-slate-200" />
                <div className="h-4 w-44 rounded-none bg-slate-200" />
              </div>
              <div className="pl-4 sm:pl-6 border-l-2 border-slate-200 space-y-1.5 animate-pulse">
                <div className="h-3.5 w-3/4 rounded-none bg-slate-200" />
                <div className="h-3.5 w-1/2 rounded-none bg-slate-200" />
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2 mb-2 text-slate-900 animate-pulse">
                <div className="h-4 w-4 rounded-none bg-slate-200" />
                <div className="h-4 w-44 rounded-none bg-slate-200" />
              </div>
              <div className="pl-4 sm:pl-6 border-l-2 border-slate-200 space-y-1.5 animate-pulse">
                <div className="h-3.5 w-3/4 rounded-none bg-slate-200" />
                <div className="h-3.5 w-2/3 rounded-none bg-slate-200" />
              </div>
            </div>
          </div>
        </div>
      </section>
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
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-white py-12 sm:py-20 lg:py-24">
        {/* Subtle background glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-brand-500/10 blur-[100px] rounded-none pointer-events-none" />

        <div className="relative z-[1] mx-auto max-w-7xl px-4 sm:px-6 text-center space-y-6">
          <StatusBadge tone="brand" icon={<Sparkles className="h-3.5 w-3.5 text-brand-600" />}>
            Khám phá thế giới công nghệ số
          </StatusBadge>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 max-w-3xl mx-auto leading-tight sm:leading-[1.15]">
            Tài khoản AI, Phần mềm & Công cụ số
          </h1>

          <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Khám phá các tài khoản AI, phần mềm và công cụ hỗ trợ học tập, làm việc, lập trình. Đặt
            hàng nhanh chóng, thanh toán tiện lợi và nhận sản phẩm tự động.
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
        <div className="relative z-[1] mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
          {/* Category Quick Tabs with static prefix and pulsing pills */}
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-none overscroll-x-contain pb-0.5 text-xs min-w-0 flex-1">
              <span className="font-semibold text-slate-400 uppercase tracking-wider text-[11px] mr-1 hidden sm:inline whitespace-nowrap">
                Danh mục:
              </span>
              <span className="control-compact catalog-category-chip" data-active="true">
                Tất cả danh mục
              </span>
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="control-compact w-24 bg-slate-200 animate-pulse shrink-0" />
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

          {/* Products Grid Header */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
                Sản phẩm nổi bật & Mới nhất
              </h2>
            </div>
            <Link
              href="/products"
              className="control inline-flex shrink-0 items-center gap-1 border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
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
