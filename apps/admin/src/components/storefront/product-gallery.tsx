'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Package } from 'lucide-react';

export interface ProductGalleryProps {
  images: string[];
  title: string;
  categoryName?: string;
}

export function ProductGallery({ images, title, categoryName = 'Sản phẩm số' }: ProductGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);

  const validImages = (images || []).filter(Boolean);
  const activeImage = validImages[selectedIndex] || validImages[0];
  const hasMultipleImages = validImages.length > 1;

  if (validImages.length === 0) {
    return (
      <div className="w-full">
        <div
          data-product-image="true"
          className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden bg-slate-50 border border-slate-200/80 flex items-center justify-center shadow-2xs"
        >
          <div className="flex flex-col items-center justify-center text-slate-400 select-none p-6 text-center">
            <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-white border border-slate-200/80 text-brand-600 mb-3 shadow-2xs">
              <Package className="h-6 w-6 sm:h-7 sm:w-7 text-slate-600" />
            </div>
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
              {categoryName}
            </span>
            <span className="text-xs text-slate-400 mt-1">
              Bản quyền số bàn giao tự động
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-3">
      {/* Primary Display Container: Strict 16:10 Aspect Ratio with object-contain */}
      <div
        data-product-image="true"
        className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden bg-slate-50 border border-slate-200/80 flex items-center justify-center p-2 sm:p-3 shadow-2xs"
      >
        <Image
          src={activeImage}
          alt={title}
          fill
          sizes="(max-width: 1024px) 100vw, 45vw"
          className="object-contain p-2"
          priority
        />
      </div>

      {/* Thumbnails Row: ONLY rendered if multiple images exist */}
      {hasMultipleImages && (
        <div
          role="tablist"
          aria-label="Danh sách ảnh sản phẩm"
          className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
        >
          {validImages.map((imgUrl, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={`${imgUrl}-${idx}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`Xem ảnh ${idx + 1}`}
                onClick={() => setSelectedIndex(idx)}
                className={`relative aspect-[16/10] w-16 sm:w-20 rounded-lg overflow-hidden border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 shrink-0 bg-slate-50 ${
                  isSelected
                    ? 'border-brand-500 shadow-2xs ring-1 ring-brand-500'
                    : 'border-slate-200 hover:border-slate-300 opacity-70 hover:opacity-100'
                }`}
              >
                <Image
                  src={imgUrl}
                  alt={`${title} - ảnh ${idx + 1}`}
                  fill
                  sizes="80px"
                  className="object-contain p-1"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
