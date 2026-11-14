'use client';

import React from 'react';
import { PackageX, RotateCcw, AlertCircle } from 'lucide-react';
import { type PublicCatalogProduct } from '@/lib/catalog-client';
import { ProductCard } from './product-card';
import { ProductGridSkeleton } from './catalog-skeletons';

interface ProductGridProps {
  products: PublicCatalogProduct[];
  isLoading?: boolean;
  isFetching?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function ProductGrid({
  products,
  isLoading,
  isFetching,
  error,
  onRetry,
  emptyTitle = 'Không tìm thấy sản phẩm',
  emptyDescription = 'Hiện tại chưa có sản phẩm nào phù hợp với bộ lọc đã chọn.',
}: ProductGridProps) {
  if (isLoading && products.length === 0) {
    return <ProductGridSkeleton count={8} />;
  }

  if (error && products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-red-200 bg-red-50/70 p-8 text-center sm:p-12">
        <AlertCircle className="h-10 w-10 text-red-500" />
        <h3 className="mt-3 text-base font-bold text-red-900">Không thể tải danh sách sản phẩm</h3>
        <p className="mt-1 text-xs text-red-600 max-w-md mx-auto">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-red-700 transition active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Thử lại</span>
          </button>
        )}
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-200/90 bg-white p-8 text-center sm:p-14 shadow-card">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
          <PackageX className="h-7 w-7" />
        </div>
        <h3 className="mt-4 text-base font-bold text-slate-800">{emptyTitle}</h3>
        <p className="mt-1.5 text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
          {emptyDescription}
        </p>
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 transition-opacity duration-200 ${
        isFetching ? 'opacity-60 pointer-events-none' : 'opacity-100'
      }`}
    >
      {products.map((product) => (
        <ProductCard key={product.id || product.slug} product={product} />
      ))}
    </div>
  );
}
