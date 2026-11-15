'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShoppingCart,
  Zap,
  Check,
  Send,
  ArrowRight,
  PackageX,
  Plus,
  Minus,
} from 'lucide-react';
import { useCart } from '@/lib/cart-context';
import type { PublicCatalogProduct } from '@/lib/catalog-client';

interface ProductPurchaseActionsProps {
  product: PublicCatalogProduct;
}

export function ProductPurchaseActions({ product }: ProductPurchaseActionsProps) {
  const router = useRouter();
  const { addItem, selectItemForCheckout } = useCart();
  const [quantity, setQuantity] = useState<number>(1);
  const [addedToast, setAddedToast] = useState<boolean>(false);

  const isAvailable = product.availability === 'AVAILABLE';
  const categoryName = product.category?.name || 'Sản phẩm số';

  const handleIncrement = () => {
    setQuantity((prev) => Math.min(10, prev + 1));
  };

  const handleDecrement = () => {
    setQuantity((prev) => Math.max(1, prev - 1));
  };

  const handleAddToCart = () => {
    if (!isAvailable) return;
    addItem(
      {
        productId: product.id,
        slug: product.slug,
        title: product.title,
        priceVnd: product.priceVnd,
        categoryName,
      },
      quantity,
    );
    setAddedToast(true);
    setTimeout(() => setAddedToast(false), 3000);
  };

  const handleBuyNow = () => {
    if (!isAvailable) return;
    addItem(
      {
        productId: product.id,
        slug: product.slug,
        title: product.title,
        priceVnd: product.priceVnd,
        categoryName,
      },
      quantity,
    );
    // Create a checkout draft without mutating or filtering the cart.
    selectItemForCheckout(product.id, {
      productId: product.id,
      slug: product.slug,
      title: product.title,
      priceVnd: product.priceVnd,
      quantity,
      categoryName,
    });
    router.push('/checkout');
  };

  const telegramInquiryUrl = `https://t.me/phohoccode?text=${encodeURIComponent(
    `Chào PhoStore, tôi muốn hỏi mua sản phẩm: ${product.title} (Mã: ${product.slug})`,
  )}`;

  if (!isAvailable) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex items-center gap-2 text-slate-700">
          <PackageX className="h-4 w-4 text-slate-400" />
          <span className="text-xs sm:text-sm font-bold">Sản phẩm hiện đang tạm hết hàng</span>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          Hiện tại kho hàng số đang trong thời gian bổ sung bản quyền. Quý khách có thể liên hệ
          trực tiếp với kỹ thuật viên qua Telegram để nhận thông báo ngay khi có hàng.
        </p>
        <div>
          <a
            href={telegramInquiryUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition active:scale-95"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Liên hệ qua Telegram @phohoccode</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Mobile: 2 compact rows | Desktop (sm): 1 unified horizontal row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
        {/* Row 1 on mobile: Stepper + Add to Cart */}
        <div className="flex items-center gap-2.5 sm:contents">
          {/* Quantity Stepper (>=44px touch targets) */}
          <div className="flex items-center rounded-xl border border-slate-200 bg-white shadow-2xs h-11 shrink-0">
            <button
              type="button"
              onClick={handleDecrement}
              disabled={quantity <= 1}
              className="flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-l-xl text-slate-600 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              aria-label="Giảm số lượng"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center text-sm font-bold text-slate-900 tabular-nums select-none">
              {quantity}
            </span>
            <button
              type="button"
              onClick={handleIncrement}
              disabled={quantity >= 10}
              className="flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-r-xl text-slate-600 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              aria-label="Tăng số lượng"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Add To Cart (Secondary action) */}
          <button
            type="button"
            onClick={handleAddToCart}
            className="flex-1 sm:flex-initial inline-flex h-11 min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200/90 bg-white px-4 sm:px-5 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs hover:bg-slate-50 hover:border-slate-300 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            {addedToast ? (
              <>
                <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                <span className="text-emerald-700 font-bold whitespace-nowrap">Đã thêm!</span>
              </>
            ) : (
              <>
                <ShoppingCart className="h-4 w-4 text-slate-500 shrink-0" />
                <span className="whitespace-nowrap">Thêm vào giỏ</span>
              </>
            )}
          </button>
        </div>

        {/* Row 2 on mobile / Right on desktop: Buy Now (Primary action) */}
        <button
          type="button"
          onClick={handleBuyNow}
          className="w-full sm:flex-1 inline-flex h-11 min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 text-sm font-bold text-white shadow-sm hover:bg-brand-600 active:bg-brand-700 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
        >
          <Zap className="h-4 w-4 shrink-0 fill-current" />
          <span>Mua ngay</span>
          <ArrowRight className="h-4 w-4 shrink-0" />
        </button>
      </div>

      {/* Added Toast Notice Banner */}
      {addedToast && (
        <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200/90 p-2.5 sm:p-3 text-xs text-emerald-800 animate-fadeIn">
          <div className="flex items-center gap-2">
            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span>Đã thêm <strong>{quantity}</strong> sản phẩm vào giỏ hàng.</span>
          </div>
          <Link
            href="/cart"
            className="font-bold underline hover:text-emerald-950 transition ml-2 shrink-0 inline-flex items-center gap-1"
          >
            <span>Xem giỏ hàng</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      )}
    </div>
  );
}
