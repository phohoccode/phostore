import React from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Package,
  Tag,
  CheckCircle2,
  ShieldCheck,
  FileText,
  Calendar,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { ProductPurchaseActions } from '@/components/storefront/product-purchase-actions';
import { serverFetchPublicCatalog } from '@/lib/server/catalog-api';
import {
  formatVnd,
  formatDateTime,
  getAvailabilityMeta,
  type PublicCatalogProduct,
} from '@/lib/catalog-client';

interface ProductDetailPageProps {
  params: {
    slug: string;
  };
}

export async function generateMetadata({ params }: ProductDetailPageProps): Promise<Metadata> {
  const product = await serverFetchPublicCatalog<PublicCatalogProduct>(
    `products/${encodeURIComponent(params.slug)}`,
  );

  if (!product) {
    return {
      title: 'Không tìm thấy sản phẩm | PhoStore',
      description: 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh trên PhoStore.',
    };
  }

  const desc =
    product.shortDescription ||
    product.description ||
    `Mua bản quyền ${product.title} chính hãng tại PhoStore.`;

  return {
    title: `${product.title} | PhoStore Digital Goods`,
    description: desc,
    openGraph: {
      title: `${product.title} - PhoStore`,
      description: desc,
      type: 'website',
    },
  };
}

export default async function ProductDetailPage({ params }: ProductDetailPageProps) {
  const product = await serverFetchPublicCatalog<PublicCatalogProduct>(
    `products/${encodeURIComponent(params.slug)}`,
  );

  if (!product) {
    notFound();
  }

  const availability = getAvailabilityMeta(product.availability);
  const categoryName = product.category?.name || 'Sản phẩm số';
  const thumbnailSrc =
    (product as { imageUrl?: string; thumbnailUrl?: string }).imageUrl ||
    (product as { imageUrl?: string; thumbnailUrl?: string }).thumbnailUrl;

  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />

      <main className="flex-1">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 sm:py-8 space-y-6 sm:space-y-8">
          {/* Breadcrumb Navigation - Compact & scrollable on mobile */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 overflow-x-auto scrollbar-none py-1">
            <Link href="/" className="hover:text-slate-800 transition shrink-0">
              Trang chủ
            </Link>
            <span className="text-slate-300">/</span>
            <Link href="/products" className="hover:text-slate-800 transition shrink-0">
              Sản phẩm
            </Link>
            {product.category && (
              <>
                <span className="text-slate-300">/</span>
                <Link
                  href={`/products?category=${encodeURIComponent(product.category.slug)}`}
                  className="hover:text-slate-800 transition truncate max-w-[120px] sm:max-w-none shrink-0"
                >
                  {product.category.name}
                </Link>
              </>
            )}
            <span className="text-slate-300">/</span>
            <span className="text-brand-600 font-semibold truncate max-w-[140px] sm:max-w-[240px] shrink-0">
              {product.title}
            </span>
          </nav>

          {/* Primary Product Detail - Responsive 2-Column Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-12 items-start">
            {/* Left Column: Visual Asset Display (Compact Mobile Height 180-220px, Square on Desktop) */}
            <div className="lg:col-span-5 w-full">
              <div className="relative w-full aspect-[16/10] sm:aspect-[16/9] lg:aspect-square max-h-[220px] sm:max-h-[280px] lg:max-h-none rounded-2xl overflow-hidden bg-slate-100 border border-slate-200/80 shadow-2xs">
                {thumbnailSrc ? (
                  <Image
                    src={thumbnailSrc}
                    alt={product.title}
                    fill
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="object-cover"
                    priority
                  />
                ) : (
                  <div className="h-full w-full bg-gradient-to-br from-slate-50 via-slate-100/70 to-brand-50/30 flex items-center justify-center">
                    <div className="flex flex-col items-center justify-center text-slate-400 select-none p-4 text-center">
                      <div className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-2xl bg-white shadow-2xs border border-slate-200/80 text-brand-600 mb-2">
                        <Package className="h-5 w-5 sm:h-6 sm:w-6 text-slate-600" />
                      </div>
                      <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                        {categoryName}
                      </span>
                      <span className="text-[11px] text-slate-400 mt-0.5">
                        Bản quyền số bàn giao tự động
                      </span>
                    </div>
                  </div>
                )}

                {/* Badges on Thumbnail */}
                <div className="absolute top-2.5 left-2.5 z-10 max-w-[55%]">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/95 backdrop-blur-sm px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200/80 shadow-2xs">
                    <Tag className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                    <span className="truncate">{categoryName}</span>
                  </span>
                </div>

                <div className="absolute top-2.5 right-2.5 z-10">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold shadow-2xs backdrop-blur-sm ${availability.badgeClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${availability.dotClass}`} />
                    <span>{availability.label}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column: Title, Pricing & Details */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-4 sm:space-y-6">
              <div>
                {/* Category & SKU metadata strip - Clean wrap, no overflow */}
                <div className="flex flex-wrap items-center gap-2 mb-1.5 text-xs">
                  <span className="font-semibold text-brand-600 uppercase tracking-wider text-[11px]">
                    {categoryName}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="font-mono text-[11px] text-slate-400 break-all select-all">
                    SKU: {product.slug}
                  </span>
                </div>

                <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 leading-snug">
                  {product.title}
                </h1>

                {/* Price Row (Compact & punchy) */}
                <div className="mt-3 pb-3 border-b border-slate-100 flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider block">
                      Giá niêm yết
                    </span>
                    <span className="mt-0.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-700 tabular-nums block">
                      {formatVnd(product.priceVnd)}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200/80">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                    <span>Chính hãng VND</span>
                  </span>
                </div>

                {/* Description */}
                {product.description && (
                  <div className="mt-3 space-y-1">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Mô tả sản phẩm
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line font-sans break-words [overflow-wrap:anywhere]">
                      {product.description}
                    </p>
                  </div>
                )}
              </div>

              {/* Product Purchase Actions & Cart Integration */}
              <div className="border-t border-slate-100 pt-4">
                <ProductPurchaseActions product={product} />
              </div>
            </div>
          </div>

          {/* Usage Instructions & Warranty Sections */}
          {(product.usageInstructions || product.warrantyPolicy) && (
            <div className="border-t border-slate-200/80 pt-6 sm:pt-8 space-y-5 sm:space-y-6">
              {product.usageInstructions && (
                <div>
                  <div className="flex items-center gap-2 mb-2 text-slate-900">
                    <FileText className="h-4 w-4 text-brand-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Hướng dẫn kích hoạt & sử dụng
                    </h3>
                  </div>
                  <div className="text-xs text-slate-600 leading-relaxed whitespace-pre-line font-sans break-words [overflow-wrap:anywhere] pl-4 sm:pl-6 border-l-2 border-brand-500/40">
                    {product.usageInstructions}
                  </div>
                </div>
              )}

              {product.warrantyPolicy && (
                <div>
                  <div className="flex items-center gap-2 mb-2 text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Chính sách bảo hành & hỗ trợ
                    </h3>
                  </div>
                  <div className="text-xs text-slate-600 leading-relaxed whitespace-pre-line font-sans break-words [overflow-wrap:anywhere] pl-4 sm:pl-6 border-l-2 border-emerald-500/40">
                    {product.warrantyPolicy}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Metadata & Sync Timestamp */}
          <div className="border-t border-slate-200/80 pt-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span>Đồng bộ gần nhất từ hệ thống:</span>
              <strong className="text-slate-700">{formatDateTime(product.lastSyncedAt)}</strong>
            </div>
            <div className="text-[11px] text-slate-400 break-all">
              Mã dữ liệu công khai: <span className="font-mono">{product.id}</span>
            </div>
          </div>
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
