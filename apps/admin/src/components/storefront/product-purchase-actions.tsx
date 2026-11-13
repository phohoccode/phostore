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
  const { addItem, isolateItemForCheckout } = useCart();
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
    // Isolate single SKU so checkout proceeds directly with this item
    isolateItemForCheckout(product.id);
    router.push('/checkout');
  };

  const telegramInquiryUrl = `https://t.me/phohoccode?text=${encodeURIComponent(
    `Chào PhoStore, tôi muốn hỏi mua sản phẩm: ${product.title} (Mã: ${product.slug})`,
  )}`;

  if (!isAvailable) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-4">
        <div className="flex items-center gap-2 text-slate-700">
          <PackageX className="h-5 w-5 text-slate-400" />
          <span className="text-sm font-bold">Sản phẩm hiện đang tạm hết hàng</span>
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
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#2AABEE] px-5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition active:scale-95"
          >
            <Send className="h-4 w-4" />
            <span>Liên hệ qua Telegram @phohoccode</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Quantity & Actions Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        {/* Quantity Stepper */}
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-2 py-1.5 shadow-2xs sm:w-auto">
          <span className="text-xs font-medium text-slate-400 pl-2 pr-3 hidden sm:inline">
            Số lượng:
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleDecrement}
              disabled={quantity <= 1}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition"
              aria-label="Giảm số lượng"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-8 text-center text-sm font-bold text-slate-900 tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              onClick={handleIncrement}
              disabled={quantity >= 10}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition"
              aria-label="Tăng số lượng"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Add To Cart */}
        <button
          type="button"
          onClick={handleAddToCart}
          className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs hover:bg-slate-50 hover:border-slate-300 transition active:scale-95"
        >
          {addedToast ? (
            <>
              <Check className="h-4 w-4 text-emerald-600" />
              <span className="text-emerald-700 font-bold">Đã thêm vào giỏ!</span>
            </>
          ) : (
            <>
              <ShoppingCart className="h-4 w-4 text-slate-500" />
              <span>Thêm vào giỏ</span>
            </>
          )}
        </button>

        {/* Buy Now */}
        <button
          type="button"
          onClick={handleBuyNow}
          className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-brand-600 transition active:scale-95"
        >
          <Zap className="h-4 w-4" />
          <span>Mua ngay</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Added Toast Notice Banner */}
      {addedToast && (
        <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200/90 p-3 text-xs text-emerald-800 animate-fadeIn">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-600" />
            <span>Đã thêm <strong>{quantity}</strong> sản phẩm vào giỏ hàng thành công.</span>
          </div>
          <Link
            href="/cart"
            className="font-bold underline hover:text-emerald-950 transition ml-2"
          >
            Xem giỏ hàng →
          </Link>
        </div>
      )}
    </div>
  );
}
