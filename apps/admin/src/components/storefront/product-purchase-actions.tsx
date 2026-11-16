'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShoppingCart,
  Zap,
  Check,
  Send,
  ArrowRight,
  PackageX,
  PackageCheck,
  Plus,
  Minus,
} from 'lucide-react';
import { useCart } from '@/lib/cart-context';
import type { PublicCatalogProduct } from '@/lib/catalog-client';
import {
  ProductPurchaseRequirements,
  validatePurchaseInputs,
  type PurchaseInputs,
} from './product-purchase-requirements';

interface ProductPurchaseActionsProps {
  product: PublicCatalogProduct;
}

export function ProductPurchaseActions({ product }: ProductPurchaseActionsProps) {
  const router = useRouter();
  const { addItem, selectItemForCheckout } = useCart();
  const [quantity, setQuantity] = useState<number>(1);
  const [addedToast, setAddedToast] = useState<boolean>(false);

  // Dynamic input state for multi-supplier product requirements (Strict Flat UI)
  const [purchaseInputs, setPurchaseInputs] = useState<PurchaseInputs>(() => ({
    customerEmail: '',
    slotMonths: product.purchaseRequirements?.allowedMonths?.[0] || 1,
    customerAccounts: [],
  }));
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const isAvailable = product.availability === 'AVAILABLE';
  const isUnknown = (product.productType || '').toLowerCase().trim() === 'unknown';
  const stockQuantity = product.stockQuantity ?? null;
  const maxQuantity = stockQuantity !== null ? Math.max(1, Math.min(10, stockQuantity)) : 10;
  const isLowStock = stockQuantity !== null && stockQuantity <= 3;
  const categoryName = product.category?.name || 'Sản phẩm số';

  useEffect(() => {
    setQuantity((current) => Math.min(current, maxQuantity));
  }, [maxQuantity]);

  const handleIncrement = () => {
    setQuantity((prev) => Math.min(maxQuantity, prev + 1));
  };

  const handleDecrement = () => {
    setQuantity((prev) => Math.max(1, prev - 1));
  };

  const validate = (): boolean => {
    const res = validatePurchaseInputs(
      product.productType,
      product.purchaseRequirements,
      quantity,
      purchaseInputs,
    );
    setValidationErrors(res.errors);
    return res.isValid;
  };

  const handleAddToCart = () => {
    if (!isAvailable || isUnknown) return;
    if (!validate()) return;
    addItem(
      {
        productId: product.id,
        slug: product.slug,
        title: product.title,
        priceVnd: product.priceVnd,
        categoryName,
        productType: product.productType,
        purchaseRequirements: product.purchaseRequirements,
        purchaseInputs,
      },
      quantity,
    );
    setAddedToast(true);
    setTimeout(() => setAddedToast(false), 3000);
  };

  const handleBuyNow = () => {
    if (!isAvailable || isUnknown) return;
    if (!validate()) return;
    addItem(
      {
        productId: product.id,
        slug: product.slug,
        title: product.title,
        priceVnd: product.priceVnd,
        categoryName,
        productType: product.productType,
        purchaseRequirements: product.purchaseRequirements,
        purchaseInputs,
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
      productType: product.productType,
      purchaseRequirements: product.purchaseRequirements,
      purchaseInputs,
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
          <span className="text-xs sm:text-sm font-bold">
            {product.availability === 'OUT_OF_STOCK'
              ? 'Sản phẩm hiện đang tạm hết hàng'
              : 'Chưa xác nhận được tồn kho sản phẩm'}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <PackageCheck className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span>
            {stockQuantity !== null ? `Tồn kho hiện tại: ${stockQuantity} sản phẩm` : 'Tồn kho: đang cập nhật'}
          </span>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          {product.availability === 'OUT_OF_STOCK'
            ? 'Hiện tại kho hàng số đang trong thời gian bổ sung bản quyền. Quý khách có thể liên hệ trực tiếp với kỹ thuật viên qua Telegram để nhận thông báo ngay khi có hàng.'
            : 'Thông tin tồn kho đang chờ cập nhật. Quý khách vui lòng thử lại sau hoặc liên hệ qua Telegram để kiểm tra.'}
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
    <div className="space-y-4">
      {/* Dynamic Requirements Form (Strict Flat UI, rendered only when needed) */}
      <ProductPurchaseRequirements
        productType={product.productType}
        purchaseRequirements={product.purchaseRequirements}
        quantity={quantity}
        inputs={purchaseInputs}
        onChange={setPurchaseInputs}
        errors={validationErrors}
      />

      {/* Mobile: 2 compact rows | Desktop (sm): 1 unified horizontal row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5 sm:gap-3">
        {/* Row 1 on mobile: Stepper + Add to Cart */}
        <div className="flex items-end gap-2.5 sm:contents">
          <div className="flex flex-col gap-1.5 shrink-0">
            <span
              role="status"
              aria-atomic="true"
              className={`inline-flex items-center gap-1 text-xs font-semibold ${stockQuantity === null ? 'text-slate-500' : isLowStock ? 'text-amber-700' : 'text-emerald-700'}`}
            >
              <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {stockQuantity !== null ? <>Còn <strong className="tabular-nums">{stockQuantity.toLocaleString('vi-VN')}</strong> sản phẩm</> : 'Tồn kho đang cập nhật'}
            </span>

            {/* Quantity Stepper (>=44px touch targets) */}
            <div className="flex items-center rounded-xl border border-slate-200 bg-white shadow-2xs h-11">
              <button
                type="button"
                onClick={handleDecrement}
                disabled={quantity <= 1 || isUnknown}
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
                disabled={quantity >= maxQuantity || isUnknown}
                className="flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-r-xl text-slate-600 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                aria-label={quantity >= maxQuantity ? `Đã chọn tối đa ${maxQuantity} sản phẩm` : 'Tăng số lượng'}
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Add To Cart (Secondary action) */}
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={isUnknown}
            title={isUnknown ? 'Sản phẩm cần liên hệ kỹ thuật trước khi đặt mua' : undefined}
            className="flex-1 sm:flex-initial inline-flex h-11 min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200/90 bg-white px-4 sm:px-5 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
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
          disabled={isUnknown}
          title={isUnknown ? 'Sản phẩm cần liên hệ kỹ thuật trước khi đặt mua' : undefined}
          className="w-full sm:flex-1 inline-flex h-11 min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 text-sm font-bold text-white shadow-sm hover:bg-brand-600 active:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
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
