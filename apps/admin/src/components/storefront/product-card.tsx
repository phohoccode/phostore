'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Package, PackageCheck, ArrowRight } from 'lucide-react';
import {
  type PublicCatalogProduct,
  formatVnd,
  getAvailabilityMeta,
} from '@/lib/catalog-client';
import { CategoryBadge, StatusBadge } from '@/components/Badge';

interface ProductCardProps {
  product: PublicCatalogProduct;
}

export function ProductCard({ product }: ProductCardProps) {
  const [imageError, setImageError] = useState(false);
  const availability = getAvailabilityMeta(product.availability);
  const categoryName = product.category?.name || 'Sản phẩm số';
  const displayDescription = product.shortDescription || product.description;
  const productUrl = `/products/${product.slug}`;

  const thumbnailSrc =
    (product as { imageUrl?: string; thumbnailUrl?: string }).imageUrl ||
    (product as { imageUrl?: string; thumbnailUrl?: string }).thumbnailUrl;
  const hasValidImage = Boolean(thumbnailSrc && !imageError);

  return (
    <article className="group relative flex h-full flex-col justify-between overflow-hidden rounded-none border border-slate-200/80 bg-white shadow-subtle transition-all duration-300 ease-out hover:-translate-y-1 hover:border-slate-300 hover:shadow-elevated">
      {/* 1. Full-Bleed Studio Thumbnail (0 padding with card border, clickable) */}
      <Link
        href={productUrl}
        tabIndex={-1}
        aria-hidden="true"
        className="block relative aspect-[16/10] w-full overflow-hidden bg-slate-100 border-b border-slate-100 shrink-0 cursor-pointer"
      >
        {hasValidImage ? (
          <Image
            src={thumbnailSrc!}
            alt={product.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-slate-100 via-slate-50 to-slate-100 flex items-center justify-center">
            <div className="flex flex-col items-center justify-center text-slate-400 select-none">
              <div className="flex h-11 w-11 items-center justify-center rounded-none bg-white shadow-2xs border border-slate-200/70 text-slate-500 transition-transform duration-300 group-hover:scale-105">
                <Package className="h-5 w-5 text-slate-400" strokeWidth={1.5} />
              </div>
              <span className="mt-2 text-[11px] font-medium tracking-wide text-slate-400">
                {categoryName}
              </span>
            </div>
          </div>
        )}

        {/* Top-Left Category Tag */}
        <div className="absolute top-3 left-3 z-10 max-w-[60%]">
          <CategoryBadge
            label={categoryName}
            className="bg-white/95 dark:bg-slate-900/95"
            maxWidthClass="max-w-full"
          />
        </div>

        {/* Top-Right Availability Badge */}
        <div className="absolute top-3 right-3 z-10">
          <StatusBadge
            tone={
              product.availability === 'AVAILABLE'
                ? 'success'
                : product.availability === 'OUT_OF_STOCK'
                  ? 'neutral'
                  : 'warning'
            }
            className="bg-white/95 dark:bg-slate-900/95"
          >
            {availability.label}
          </StatusBadge>
        </div>
      </Link>

      {/* 2. Content Body (Padding applied strictly here) */}
      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div className="space-y-1.5">
          <h3 className="text-[15px] sm:text-base font-semibold text-slate-900 group-hover:text-brand-700 transition-colors duration-200 line-clamp-2 leading-snug">
            <Link
              href={productUrl}
              className="hover:text-brand-700 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-none"
            >
              {product.title}
            </Link>
          </h3>

          <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed min-h-[2.25rem]">
            {displayDescription || 'Tài nguyên số chính hãng, bàn giao tự động và bảo hành uy tín.'}
          </p>
        </div>

        {/* Footer: Price & CTA */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-slate-400 block mb-0.5">
              Giá niêm yết
            </span>
            <span className="text-base sm:text-lg font-bold text-slate-900 tabular-nums tracking-tight group-hover:text-brand-700 transition-colors block truncate">
              {formatVnd(product.priceVnd)}
            </span>
            <span
              className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${
                product.stockQuantity !== null && product.stockQuantity !== undefined
                  ? product.stockQuantity <= 3
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                  : 'text-slate-500'
              }`}
            >
              <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {product.stockQuantity !== null && product.stockQuantity !== undefined
                ? `Còn ${product.stockQuantity} sản phẩm`
                : product.availability === 'UNKNOWN'
                  ? 'Tồn kho đang cập nhật'
                  : product.availability === 'OUT_OF_STOCK'
                    ? 'Đã hết hàng'
                    : 'Tồn kho đang cập nhật'}
            </span>
          </div>

          <Link
            href={productUrl}
            className="control-compact inline-flex items-center gap-1.5 border border-slate-200/90 bg-slate-50/80 px-3.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-brand-600 hover:text-white hover:border-brand-600 group-hover:bg-brand-600 group-hover:text-white group-hover:border-brand-600 group-hover:shadow transition-all duration-200 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label={`Xem chi tiết ${product.title}`}
          >
            <span>Chi tiết</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all duration-200" />
          </Link>
        </div>
      </div>
    </article>
  );
}
