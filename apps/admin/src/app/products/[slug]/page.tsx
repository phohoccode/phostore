import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  CheckCircle2,
  ShieldCheck,
  FileText,
  Calendar,
  Zap,
  PackageCheck,
  PackageX,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { ProductPurchaseActions } from '@/components/storefront/product-purchase-actions';
import { ExpandableProductDescription } from '@/components/storefront/expandable-product-description';
import { ProductGallery } from '@/components/storefront/product-gallery';
import { CatalogAutoRefresh } from '@/components/storefront/catalog-auto-refresh';
import { serverFetchPublicCatalog } from '@/lib/server/catalog-api';
import { StatusBadge } from '@/components/Badge';
import { ProductTypeBadge } from '@/components/StatusBadge';
import {
  formatVnd,
  formatDateTime,
  getAvailabilityMeta,
  type PublicCatalogProduct,
} from '@/lib/catalog-client';

interface ProductDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ProductDetailPageProps): Promise<Metadata> {
  const product = await serverFetchPublicCatalog<PublicCatalogProduct>(
    `products/${encodeURIComponent((await params).slug)}`,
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
    `products/${encodeURIComponent((await params).slug)}`,
  );

  if (!product) {
    notFound();
  }

  const availability = getAvailabilityMeta(product.availability);
  const categoryName = product.category?.name || 'Sản phẩm số';

  // Quantitative and qualitative inventory calculations based on data contracts
  const hasNumericStock = typeof product.stockQuantity === 'number';
  const validStock = hasNumericStock ? Math.max(0, product.stockQuantity!) : null;
  const isOutOfStock =
    product.availability === 'OUT_OF_STOCK' || (hasNumericStock && validStock === 0);
  const isLowStock = validStock !== null && validStock > 0 && validStock <= 3;

  // Support single imageUrl, legacy thumbnailUrl, or array of images
  const singleImage =
    (product as { imageUrl?: string | null; thumbnailUrl?: string | null }).imageUrl ||
    (product as { imageUrl?: string | null; thumbnailUrl?: string | null }).thumbnailUrl ||
    null;

  const rawImages: string[] = Array.isArray((product as { images?: unknown }).images)
    ? ((product as { images?: (string | null)[] }).images || []).filter(
        (img): img is string => typeof img === 'string' && img.length > 0,
      )
    : [];

  const allImages: string[] = rawImages.length > 0 ? rawImages : singleImage ? [singleImage] : [];

  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans bg-white">
      <CatalogAutoRefresh />
      <CustomerHeader />

      <main className="flex-1">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 sm:py-8 space-y-8 sm:space-y-12">
          {/* Breadcrumb Navigation - Compact & safely truncated on mobile */}
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0 py-1"
          >
            <Link href="/" className="hover:text-slate-800 transition shrink-0 whitespace-nowrap">
              Trang chủ
            </Link>
            <span className="text-slate-300 shrink-0">/</span>
            <Link href="/products" className="hover:text-slate-800 transition shrink-0 whitespace-nowrap">
              Sản phẩm
            </Link>
            {product.category && (
              <>
                <span className="text-slate-300 shrink-0">/</span>
                <Link
                  href={`/products?category=${encodeURIComponent(product.category.slug)}`}
                  className="hover:text-slate-800 transition truncate max-w-[100px] sm:max-w-none shrink-0"
                >
                  {product.category.name}
                </Link>
              </>
            )}
            <span className="text-slate-300 shrink-0">/</span>
            <span className="text-brand-600 font-semibold truncate min-w-0 flex-1 sm:flex-initial sm:max-w-[280px]">
              {product.title}
            </span>
          </nav>

          {/* Above The Fold Section: Gallery (Left ~45%) & Purchase Info (Right ~55%) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-start">
            {/* Left Column: Visual Asset Gallery (16:10 aspect ratio with object-contain) */}
            <div className="lg:col-span-5 w-full">
              <ProductGallery
                images={allImages}
                title={product.title}
                categoryName={categoryName}
              />
            </div>

            {/* Right Column: Title, Pricing, Highlights & Purchase Actions */}
            <div className="lg:col-span-7 flex flex-col space-y-4 sm:space-y-5">
              {/* Category & Product Classification Labels (Redundant status badge removed to prevent duplicate messaging) */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-brand-600 uppercase tracking-wider">
                  {categoryName}
                </span>
                {product.productType && <ProductTypeBadge productType={product.productType} />}
              </div>

              {/* Product Title (Natural word wrap, accessible typography) */}
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 leading-snug break-words">
                {product.title}
              </h1>

              {/* Price Box in Flat UI with Integrated Real Inventory Status */}
              <div className="rounded-none bg-slate-50/80 border border-slate-100 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-4">
                <div>
                  <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider block">
                    Giá niêm yết
                  </span>
                  <span className="mt-0.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-700 tabular-nums block">
                    {formatVnd(product.priceVnd)}
                  </span>
                  <span className="mt-1 block text-[11px] text-slate-500">
                    Đơn vị VND • Đã gồm nghĩa vụ thuế hiện hành • Miễn phí thanh toán &amp; giao số (0 ₫){' '}
                    <Link href="/policies/pricing" className="text-brand-700 hover:underline">
                      (Chính sách giá)
                    </Link>
                  </span>
                </div>

                {/* Quantitative or qualitative stock indicator - aligned right on desktop, underneath on mobile */}
                <div className="self-start sm:self-auto sm:text-right shrink-0">
                  {isOutOfStock ? (
                    <StatusBadge
                      tone="neutral"
                      icon={<PackageX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />}
                    >
                      Tạm hết hàng
                    </StatusBadge>
                  ) : validStock !== null && validStock > 0 ? (
                    isLowStock ? (
                      <StatusBadge
                        tone="warning"
                        icon={
                          <PackageCheck className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                        }
                      >
                        <span>
                          Chỉ còn{' '}
                          <strong className="tabular-nums font-bold">
                            {validStock.toLocaleString('vi-VN')}
                          </strong>{' '}
                          sản phẩm
                        </span>
                      </StatusBadge>
                    ) : (
                      <StatusBadge
                        tone="success"
                        icon={
                          <PackageCheck
                            className="h-3.5 w-3.5 text-emerald-600"
                            aria-hidden="true"
                          />
                        }
                      >
                        <span>
                          Còn{' '}
                          <strong className="tabular-nums font-bold">
                            {validStock.toLocaleString('vi-VN')}
                          </strong>{' '}
                          sản phẩm
                        </span>
                      </StatusBadge>
                    )
                  ) : product.availability === 'AVAILABLE' ? (
                    <StatusBadge tone="info">Sẵn sàng bàn giao</StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">Đang cập nhật tồn kho</StatusBadge>
                  )}
                </div>
              </div>

              {/* Digital Goods Trust Highlights (Refined, grounded in data, no overstated claims) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 py-3 border-y border-slate-100 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="text-[11px] font-medium leading-tight text-slate-700">
                    {product.productType === 'upgrade_account'
                      ? 'Nâng cấp theo danh sách'
                      : 'Bàn giao tự động tức thì'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="text-[11px] font-medium leading-tight text-slate-700">
                    {product.warrantyPolicy ? 'Bảo hành theo cam kết' : 'Bảo hành kích hoạt'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-brand-600 shrink-0" />
                  <span className="text-[11px] font-medium leading-tight text-slate-700">
                    Hỗ trợ kỹ thuật trực tiếp
                  </span>
                </div>
              </div>

              {/* Product Purchase Actions & Cart Integration (Immediately visible above the fold) */}
              <div className="pt-1">
                <ProductPurchaseActions product={product} />
              </div>
            </div>
          </div>

          {/* Product Description & In-Depth Details Section (Centered 760-900px readable width) */}
          <section className="border-t border-slate-200/80 pt-8 sm:pt-12">
            <div className="space-y-8 sm:space-y-10">
              {/* Section Header */}
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-brand-600 shrink-0" />
                  <span>Mô tả chi tiết sản phẩm</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Thông tin chi tiết, hình thức nhận hàng và quyền lợi đi kèm của sản phẩm.
                </p>
              </div>

              {/* Markdown Description Renderer (Safe, GFM, responsive code/table) */}
              {product.description ? (
                <div className="prose prose-slate max-w-none">
                  <ExpandableProductDescription content={product.description} />
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-400">
                  Chưa có mô tả chi tiết cho sản phẩm này.
                </div>
              )}

              {/* Usage Instructions & Warranty Sections */}
              {(product.usageInstructions || product.warrantyPolicy) && (
                <div className="space-y-6 pt-6 border-t border-slate-100">
                  {product.usageInstructions && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-slate-900">
                        <FileText className="h-4 w-4 text-brand-600 shrink-0" />
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                          Hướng dẫn kích hoạt & sử dụng
                        </h3>
                      </div>
                      <div className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line font-sans break-words [overflow-wrap:anywhere] pl-4 sm:pl-6 border-l-2 border-brand-500/40">
                        {product.usageInstructions}
                      </div>
                    </div>
                  )}

                  {product.warrantyPolicy && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-slate-900">
                        <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                          Chính sách bảo hành & hỗ trợ
                        </h3>
                      </div>
                      <div className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line font-sans break-words [overflow-wrap:anywhere] pl-4 sm:pl-6 border-l-2 border-emerald-500/40">
                        {product.warrantyPolicy}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Sync Timestamp (Clean & minimal, technical identifiers hidden) */}
              <div className="border-t border-slate-100 pt-4 text-xs text-slate-400 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>
                    Cập nhật gần nhất:{' '}
                    <strong className="text-slate-600 font-medium">
                      {formatDateTime(product.lastSyncedAt)}
                    </strong>
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">PhoStore • Sản phẩm & Dịch vụ số</div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
