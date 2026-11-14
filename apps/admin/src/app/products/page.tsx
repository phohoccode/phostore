'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { CatalogFilters } from '@/components/storefront/catalog-filters';
import { ProductGrid } from '@/components/storefront/product-grid';
import {
  fetchCatalogCategories,
  fetchCatalogProducts,
  type PublicCatalogCategory,
  type PublicCatalogProduct,
  type PublicCatalogAvailability,
  type CatalogSortOption,
} from '@/lib/catalog-client';
import { ChevronLeft, ChevronRight, Layers, ArrowLeft } from 'lucide-react';
import { catalogProductsQueryCache, createQueryKey } from '@/lib/query-cache';

export default function CatalogProductsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // URL search params state
  const qParam = searchParams.get('q') || '';
  const categoryParam = searchParams.get('category') || '';
  const availabilityParam = (searchParams.get('availability') as PublicCatalogAvailability) || '';
  const sortParam = (searchParams.get('sort') as CatalogSortOption) || 'newest';
  const pageParam = parseInt(searchParams.get('page') || '1', 10);

  const initialKey = createQueryKey('catalog', {
    q: qParam || undefined,
    category: categoryParam || undefined,
    availability: availabilityParam || undefined,
    sort: sortParam,
    page: pageParam > 0 ? pageParam : 1,
    limit: 24,
  });
  const cachedInitial = catalogProductsQueryCache.get(initialKey);

  const [categories, setCategories] = useState<PublicCatalogCategory[]>([]);
  const [products, setProducts] = useState<PublicCatalogProduct[]>(() => cachedInitial?.data ?? []);
  const [page, setPage] = useState<number>(pageParam > 0 ? pageParam : 1);
  const [limit] = useState<number>(24);
  const [total, setTotal] = useState<number>(() => cachedInitial?.total ?? 0);
  const [hasNext, setHasNext] = useState<boolean>(() => (cachedInitial?.total ?? 0) > 24);
  const [isLoading, setIsLoading] = useState<boolean>(() => !cachedInitial);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const catalogRequestIdRef = useRef<number>(0);

  // Update URL search parameters without triggering a full page reload
  const updateUrlParams = useCallback(
    (newParams: Record<string, string | number | undefined | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(newParams)) {
        if (val === undefined || val === null || val === '') {
          params.delete(key);
        } else {
          params.set(key, String(val));
        }
      }
      const qs = params.toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  // Load categories once
  useEffect(() => {
    let active = true;
    fetchCatalogCategories()
      .then((cats) => {
        if (active) setCategories(cats);
      })
      .catch(() => {
        // Categories load failure does not block products
      });
    return () => {
      active = false;
    };
  }, []);

  // Fetch products with abort handling and query caching
  const loadProducts = useCallback(
    async (options?: { forceRefresh?: boolean }) => {
      const currentRequestId = ++catalogRequestIdRef.current;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const queryKey = createQueryKey('catalog', {
        q: qParam || undefined,
        category: categoryParam || undefined,
        availability: availabilityParam || undefined,
        sort: sortParam,
        page,
        limit,
      });

      const cached = catalogProductsQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh) {
        setProducts(cached.data);
        setTotal(cached.total ?? cached.data.length);
        setHasNext((cached.total ?? cached.data.length) > page * limit);
        setIsLoading(false);
        return;
      }

      if (products.length === 0) {
        setIsLoading(true);
      }
      setIsFetching(true);
      setError(null);

      try {
        const res = await fetchCatalogProducts(
          {
            q: qParam || undefined,
            category: categoryParam || undefined,
            availability: availabilityParam || undefined,
            sort: sortParam,
            page,
            limit,
          },
          controller.signal,
        );

        if (currentRequestId !== catalogRequestIdRef.current) return;

        catalogProductsQueryCache.set(queryKey, res.items, res.total);
        setProducts(res.items);
        setTotal(res.total);
        setHasNext(res.hasNext);
        setIsLoading(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return; // aborted by new request
        }
        if (currentRequestId !== catalogRequestIdRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách sản phẩm. Vui lòng kiểm tra lại kết nối.',
        );
        setIsLoading(false);
      } finally {
        if (currentRequestId === catalogRequestIdRef.current) {
          setIsFetching(false);
        }
      }
    },
    [qParam, categoryParam, availabilityParam, sortParam, page, limit, products.length],
  );

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  // Handlers for filter controls
  const handleSearchChange = (newQ: string) => {
    setPage(1);
    updateUrlParams({ q: newQ || null, page: 1 });
  };

  const handleSelectCategory = (newCat?: string) => {
    setPage(1);
    updateUrlParams({ category: newCat || null, page: 1 });
  };

  const handleSelectAvailability = (newAvail?: PublicCatalogAvailability) => {
    setPage(1);
    updateUrlParams({ availability: newAvail || null, page: 1 });
  };

  const handleSelectSort = (newSort: CatalogSortOption) => {
    setPage(1);
    updateUrlParams({ sort: newSort, page: 1 });
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || (newPage > totalPages && !hasNext)) return;
    setPage(newPage);
    updateUrlParams({ page: newPage });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />

      <main className="flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
          {/* Header & Breadcrumb */}
          <div>
            <div className="flex items-center gap-2 mb-2 text-xs text-slate-500">
              <Link href="/" className="hover:text-slate-800 transition">
                Trang chủ
              </Link>
              <span className="text-slate-300">/</span>
              <span className="text-brand-600 font-semibold">Cửa hàng sản phẩm</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Danh mục sản phẩm số & Công cụ
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Khám phá toàn bộ phần mềm bản quyền, tài khoản developer và công cụ lập trình chính hãng.
            </p>
          </div>

          {/* Filters Bar */}
          <CatalogFilters
            categories={categories}
            selectedCategory={categoryParam}
            onSelectCategory={handleSelectCategory}
            selectedAvailability={availabilityParam}
            onSelectAvailability={handleSelectAvailability}
            selectedSort={sortParam}
            onSelectSort={handleSelectSort}
            searchQuery={qParam}
            onSearchChange={handleSearchChange}
          />

          {/* Results Summary & Product Grid */}
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              {!isLoading && (
                <span>
                  Hiển thị <strong className="text-slate-800">{products.length}</strong> trên{' '}
                  <strong className="text-slate-800">{total}</strong> sản phẩm công khai
                </span>
              )}
            </div>

            <ProductGrid
              products={products}
              isLoading={isLoading}
              isFetching={isFetching}
              error={error}
              onRetry={() => void loadProducts({ forceRefresh: true })}
              emptyTitle="Không có sản phẩm nào phù hợp"
              emptyDescription={
                qParam || categoryParam || availabilityParam
                  ? 'Không tìm thấy sản phẩm nào khớp với điều kiện tìm kiếm. Hãy thử bỏ bớt bộ lọc.'
                  : 'Hiện tại chưa có sản phẩm nào được công khai trong danh mục này.'
              }
            />
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 pt-6 text-xs text-slate-500">
              <div>
                Trang <span className="font-bold text-slate-800">{page}</span> trên{' '}
                <span className="font-bold text-slate-800">{totalPages}</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1 || isFetching}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Trang trước</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePageChange(page + 1)}
                  disabled={(!hasNext && page >= totalPages) || isFetching}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  <span>Trang sau</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
