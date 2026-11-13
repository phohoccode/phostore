import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Package,
  ArrowLeft,
  Tag,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Send,
  FileText,
  Info,
  Calendar,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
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
  const telegramInquiryUrl = `https://t.me/phohoccode?text=${encodeURIComponent(
    `Chào PhoStore, tôi muốn tìm hiểu và đặt mua sản phẩm: ${product.title} (Mã: ${product.slug})`,
  )}`;

  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col font-sans">
      <CustomerHeader />

      <main className="flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
          {/* Breadcrumb Navigation */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
            <Link href="/" className="hover:text-slate-800 transition">
              Trang chủ
            </Link>
            <span className="text-slate-300">/</span>
            <Link href="/products" className="hover:text-slate-800 transition">
              Sản phẩm
            </Link>
            {product.category && (
              <>
                <span className="text-slate-300">/</span>
                <Link
                  href={`/products?category=${encodeURIComponent(product.category.slug)}`}
                  className="hover:text-slate-800 transition"
                >
                  {product.category.name}
                </Link>
              </>
            )}
            <span className="text-slate-300">/</span>
            <span className="text-brand-600 font-semibold truncate max-w-[200px]">
              {product.title}
            </span>
          </nav>

          {/* Primary Product Card */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-10 shadow-card">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
              {/* Left Column: Visual Asset Display */}
              <div className="lg:col-span-5 flex flex-col items-center">
                <div className="relative aspect-square w-full rounded-2xl bg-gradient-to-br from-slate-50 via-slate-100 to-brand-50/40 border border-slate-200/80 p-6 flex flex-col items-center justify-center text-center shadow-xs">
                  {/* Subtle decorative grid */}
                  <div className="absolute inset-0 bg-[radial-gradient(#10b981_1px,transparent_1px)] [background-size:16px_16px] opacity-20" />

                  <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-white text-brand-600 shadow-md border border-slate-200/60 mb-4">
                    <Package className="h-10 w-10" />
                  </div>

                  <span className="relative text-xs font-bold uppercase tracking-wider text-slate-500">
                    Bản quyền số chính hãng
                  </span>
                  <span className="relative mt-1 text-[11px] text-slate-400">
                    Bàn giao mã bản quyền / tài khoản
                  </span>

                  {/* Badges */}
                  <div className="absolute top-3.5 left-3.5">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200 shadow-2xs">
                      <Tag className="h-3.5 w-3.5 text-slate-400" />
                      <span>{categoryName}</span>
                    </span>
                  </div>

                  <div className="absolute top-3.5 right-3.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${availability.badgeClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${availability.dotClass}`} />
                      {availability.label}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Column: Title, Pricing & Details */}
              <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
                      {categoryName}
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="font-mono text-xs text-slate-400">SKU: {product.slug}</span>
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-tight">
                    {product.title}
                  </h1>

                  {/* Price Box */}
                  <div className="mt-5 rounded-2xl bg-slate-50/80 p-5 border border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                        Giá phân phối chính hãng
                      </span>
                      <span className="mt-1 text-3xl font-bold tracking-tight text-brand-700 tabular-nums block">
                        {formatVnd(product.priceVnd)}
                      </span>
                    </div>

                    <div className="self-start sm:self-center">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Giá niêm yết chuẩn VND
                      </span>
                    </div>
                  </div>

                  {/* Description */}
                  {product.description && (
                    <div className="mt-6 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Mô tả sản phẩm
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line font-sans">
                        {product.description}
                      </p>
                    </div>
                  )}
                </div>

                {/* P03 Scope Notice & Action */}
                <div className="border-t border-slate-100 pt-5 space-y-4">
                  <div className="rounded-xl border border-brand-200/80 bg-brand-50/40 p-4 text-xs text-slate-700 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-brand-800">
                      <Info className="h-4 w-4 shrink-0 text-brand-600" />
                      <span>Thông tin đặt mua & Bàn giao sản phẩm</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600">
                      Cổng thanh toán tự động payOS trực tiếp trên website đang được đồng bộ trong
                      Phase P04. Quý khách có thể liên hệ ngay qua Telegram để được hỗ trợ kiểm tra
                      trạng thái và cấp phép nhanh chóng.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <a
                      href={telegramInquiryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#2AABEE] px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-[#229ED9] transition active:scale-95"
                    >
                      <Send className="h-4 w-4" />
                      <span>Hỏi mua qua Telegram @phohoccode</span>
                    </a>

                    <Link
                      href="/products"
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>Khám phá sản phẩm khác</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Usage Instructions & Warranty Sections */}
          {(product.usageInstructions || product.warrantyPolicy) && (
            <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-card space-y-6">
              {product.usageInstructions && (
                <div>
                  <div className="flex items-center gap-2 mb-2 text-slate-900">
                    <FileText className="h-4 w-4 text-brand-600" />
                    <h3 className="text-sm font-bold">Hướng dẫn kích hoạt & sử dụng</h3>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-700 leading-relaxed whitespace-pre-line border border-slate-100">
                    {product.usageInstructions}
                  </div>
                </div>
              )}

              {product.warrantyPolicy && (
                <div>
                  <div className="flex items-center gap-2 mb-2 text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <h3 className="text-sm font-bold">Chính sách bảo hành & hỗ trợ</h3>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-700 leading-relaxed whitespace-pre-line border border-slate-100">
                    {product.warrantyPolicy}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Metadata & Sync Timestamp */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span>Đồng bộ gần nhất từ hệ thống:</span>
              <strong className="text-slate-700">{formatDateTime(product.lastSyncedAt)}</strong>
            </div>
            <div className="text-[11px] text-slate-400">
              Mã dữ liệu công khai: <span className="font-mono">{product.id}</span>
            </div>
          </div>
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
