'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { CatalogFilters } from '@/components/storefront/catalog-filters';
import { ProductGrid } from '@/components/storefront/product-grid';
import { MagicDotBackground } from '@/components/storefront/magic-dot-background';
import {
  fetchCatalogCategories,
  fetchCatalogProducts,
  catalogQueryKey,
  type PublicCatalogCategory,
  type PublicCatalogProduct,
  type PublicCatalogAvailability,
  type CatalogSortOption,
} from '@/lib/catalog-client';
import { ChevronLeft, ChevronRight, Layers, ArrowLeft } from 'lucide-react';
import {
  catalogProductsQueryCache,
  SUPPLIER_SALES_CHANGED_EVENT,
} from '@/lib/query-cache';

export default function CatalogProductsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // URL search params state
  const qParam = searchParams.get('q') || '';
  const categoryParam = searchParams.get('category') || '';
  const availabilityParam = (searchParams.get('availability') as PublicCatalogAvailability) || '';
  const sortParam = (searchParams.get('sort') as CatalogSortOption) || 'newest';
  const pageParam = Number(searchParams.get('page') || '1');
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

  const initialKey = catalogQueryKey({
    q: qParam || undefined,
    category: categoryParam || undefined,
    availability: availabilityParam || undefined,
    sort: sortParam,
    page,
    limit: 24,
  });
  const cachedInitial = catalogProductsQueryCache.get(initialKey);

  const [categories, setCategories] = useState<PublicCatalogCategory[]>([]);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryRetryKey, setCategoryRetryKey] = useState(0);
  const [products, setProducts] = useState<PublicCatalogProduct[]>(() => cachedInitial?.data ?? []);
  const [limit] = useState<number>(24);
  const [total, setTotal] = useState<number>(() => cachedInitial?.total ?? 0);
  const [hasNext, setHasNext] = useState<boolean>(() => (cachedInitial?.total ?? 0) > page * 24);
  const [isLoading, setIsLoading] = useState<boolean>(() => !cachedInitial);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const catalogRequestIdRef = useRef<number>(0);
  const inFlightKeyRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      catalogRequestIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, []);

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
    const controller = new AbortController();
    setCategoryError(null);
    fetchCatalogCategories(controller.signal)
      .then((cats) => {
        if (active) setCategories(cats);
      })
      .catch(() => {
        if (active)
          setCategoryError('Không thể tải danh mục. Bạn vẫn có thể xem toàn bộ sản phẩm.');
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [categoryRetryKey]);

  const retryCategories = useCallback(() => {
    setCategoryRetryKey((value) => value + 1);
  }, []);

  // Fetch products with abort handling and query caching
  const loadProducts = useCallback(
    async (options?: { forceRefresh?: boolean; background?: boolean }) => {
      const queryKey = catalogQueryKey({
        q: qParam || undefined,
        category: categoryParam || undefined,
        availability: availabilityParam || undefined,
        sort: sortParam,
        page,
        limit,
      });
      if (options?.background && inFlightKeyRef.current === queryKey) return;
      const currentRequestId = ++catalogRequestIdRef.current;
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightKeyRef.current = queryKey;

      const cached = catalogProductsQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh) {
        setProducts(cached.data);
        setTotal(cached.total ?? cached.data.length);
        setHasNext((cached.total ?? cached.data.length) > page * limit);
        setError(null);
        setIsLoading(false);
      }

      if (!options?.background && (!cached || options?.forceRefresh)) setIsLoading(true);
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
          options?.forceRefresh,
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
        setProducts([]);
        setTotal(0);
        setHasNext(false);
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách sản phẩm. Vui lòng kiểm tra lại kết nối.',
        );
        setIsLoading(false);
      } finally {
        if (currentRequestId === catalogRequestIdRef.current) {
          inFlightKeyRef.current = null;
          setIsFetching(false);
        }
      }
    },
    [qParam, categoryParam, availabilityParam, sortParam, page, limit],
  );

  useEffect(() => {
    void loadProducts();
    return () => {
      catalogRequestIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, [loadProducts]);

  // An admin switch may be changed in another tab. Drop the in-memory snapshot
  // immediately so a disabled supplier cannot remain visible for the cache TTL.
  useEffect(() => {
    const refresh = () => {
      catalogProductsQueryCache.delete(initialKey);
      void loadProducts({ forceRefresh: true, background: true });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SUPPLIER_SALES_CHANGED_EVENT && event.newValue) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(SUPPLIER_SALES_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(SUPPLIER_SALES_CHANGED_EVENT, refresh);
    };
  }, [initialKey, loadProducts]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible')
        void loadProducts({ forceRefresh: true, background: true });
    };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [loadProducts]);

  // Handlers for filter controls
  const handleSearchChange = useCallback(
    (newQ: string) => updateUrlParams({ q: newQ || null, page: 1 }),
    [updateUrlParams],
  );

  const handleSelectCategory = useCallback(
    (newCat?: string) => updateUrlParams({ category: newCat || null, page: 1 }),
    [updateUrlParams],
  );

  const handleSelectAvailability = useCallback(
    (newAvail?: PublicCatalogAvailability) =>
      updateUrlParams({ availability: newAvail || null, page: 1 }),
    [updateUrlParams],
  );

  const handleSelectSort = useCallback(
    (newSort: CatalogSortOption) => updateUrlParams({ sort: newSort, page: 1 }),
    [updateUrlParams],
  );

  const totalPages = Math.max(1, Math.ceil(total / limit));

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || (newPage > totalPages && !hasNext)) return;
    updateUrlParams({ page: newPage });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />

      <main className="relative overflow-hidden flex-1 py-8 sm:py-12 bg-surface-bg">
        <MagicDotBackground preset="section" surface="light" />
        <div className="relative z-[1] mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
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
              Khám phá toàn bộ phần mềm bản quyền, tài khoản developer và công cụ lập trình chính
              hãng.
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
            categoryError={categoryError}
            onRetryCategories={retryCategories}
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
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500">
              <div>
                Trang <span className="font-bold text-slate-800">{page}</span> trên{' '}
                <span className="font-bold text-slate-800">{totalPages}</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1 || isFetching}
                  className="control inline-flex items-center gap-1 border border-slate-200 bg-white px-3.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Trang trước</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePageChange(page + 1)}
                  disabled={(!hasNext && page >= totalPages) || isFetching}
                  className="control inline-flex items-center gap-1 border border-slate-200 bg-white px-3.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition"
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
