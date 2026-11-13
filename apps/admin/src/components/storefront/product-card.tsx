'use client';

import React from 'react';
import Link from 'next/link';
import { Package, ArrowRight, ShieldCheck, Tag } from 'lucide-react';
import {
  type PublicCatalogProduct,
  formatVnd,
  getAvailabilityMeta,
} from '@/lib/catalog-client';

interface ProductCardProps {
  product: PublicCatalogProduct;
}

export function ProductCard({ product }: ProductCardProps) {
  const availability = getAvailabilityMeta(product.availability);
  const categoryName = product.category?.name || 'Sản phẩm số';
  const displayDescription = product.shortDescription || product.description;

  return (
    <article className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-subtle transition-all duration-300 ease-out hover:-translate-y-1 hover:border-slate-300 hover:shadow-elevated focus-within:ring-2 focus-within:ring-brand-500/50 focus-within:ring-offset-2">
      <div>
        {/* Minimalist Studio Thumbnail */}
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-gradient-to-b from-slate-50 via-slate-100/60 to-slate-50/80 border border-slate-200/60 p-3 flex items-center justify-center transition-colors duration-300 group-hover:border-brand-200/80">
          {/* Subtle architectural mesh grid */}
          <div
            className="absolute inset-0 opacity-35 [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_85%)] pointer-events-none"
            style={{
              backgroundImage:
                'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          />

          {/* Floating Luxury Emblem */}
          <div className="relative flex flex-col items-center text-center select-none">
            <div className="relative flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-white shadow-sm border border-slate-200/80 transition-all duration-300 group-hover:scale-105 group-hover:border-brand-200 group-hover:shadow-[0_8px_20px_-4px_rgba(53,151,125,0.18)]">
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-brand-50 to-brand-100/30 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <Package
                className="relative h-6 w-6 text-slate-700 group-hover:text-brand-600 transition-colors duration-300"
                strokeWidth={1.75}
              />
            </div>
            <span className="mt-2.5 inline-flex items-center gap-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase transition-colors duration-300 group-hover:text-brand-700">
              <ShieldCheck className="h-3 w-3 text-brand-500/80" />
              Bản quyền chính hãng
            </span>
          </div>

          {/* Top-Left Category Tag */}
          <div className="absolute top-2.5 left-2.5 z-10 max-w-[55%]">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/90 backdrop-blur-sm px-2.5 py-0.5 text-[10px] font-medium text-slate-700 border border-slate-200/80 shadow-sm">
              <Tag className="h-2.5 w-2.5 text-slate-400 shrink-0" />
              <span className="truncate">{categoryName}</span>
            </span>
          </div>

          {/* Top-Right Availability Badge */}
          <div className="absolute top-2.5 right-2.5 z-10">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold shadow-sm backdrop-blur-sm border ${
                product.availability === 'AVAILABLE'
                  ? 'bg-emerald-50/90 text-emerald-700 border-emerald-200/80'
                  : product.availability === 'OUT_OF_STOCK'
                  ? 'bg-slate-100/90 text-slate-500 border-slate-200/80'
                  : 'bg-amber-50/90 text-amber-700 border-amber-200/80'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  product.availability === 'AVAILABLE'
                    ? 'bg-emerald-500 animate-pulse'
                    : product.availability === 'OUT_OF_STOCK'
                    ? 'bg-slate-400'
                    : 'bg-amber-500'
                }`}
              />
              <span>{availability.label}</span>
            </span>
          </div>
        </div>

        {/* Typography & Information */}
        <div className="mt-3.5 space-y-1.5">
          <h3 className="text-[15px] sm:text-base font-semibold text-slate-900 group-hover:text-brand-700 transition-colors duration-200 line-clamp-2 leading-snug">
            <Link href={`/products/${product.slug}`} className="focus:outline-none">
              <span className="absolute inset-0 z-0" aria-hidden="true" />
              {product.title}
            </Link>
          </h3>

          <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed min-h-[2.25rem]">
            {displayDescription || 'Tài nguyên số chính hãng, bàn giao tự động và bảo hành uy tín.'}
          </p>
        </div>
      </div>

      {/* Footer: Price & CTA */}
      <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-end justify-between gap-3 relative z-10">
        <div className="min-w-0">
          <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-slate-400 block mb-0.5">
            Giá niêm yết
          </span>
          <span className="text-base sm:text-lg font-bold text-slate-900 tabular-nums tracking-tight group-hover:text-brand-700 transition-colors block truncate">
            {formatVnd(product.priceVnd)}
          </span>
        </div>

        <div
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm group-hover:bg-brand-600 group-hover:text-white group-hover:border-brand-600 group-hover:shadow transition-all duration-200 shrink-0"
          aria-hidden="true"
        >
          <span>Chi tiết</span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all duration-200" />
        </div>
      </div>
    </article>
  );
}
