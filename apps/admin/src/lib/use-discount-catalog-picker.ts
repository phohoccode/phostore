'use client';

import { useEffect, useState } from 'react';
import type { CatalogCategoryDto, CatalogProductDto } from '@sumistore/contracts';
import type { AdminDataProvider } from './admin-data-provider';

const PRODUCT_PAGE_SIZE = 25;

export function useDiscountCatalogPicker(options: {
  isOpen: boolean;
  scope: 'ALL' | 'PRODUCTS' | 'CATEGORIES';
  search: string;
  page: number;
  selectedIds: string[];
  dataProvider: AdminDataProvider;
}) {
  const { isOpen, scope, search, page, selectedIds, dataProvider } = options;
  const [products, setProducts] = useState<CatalogProductDto[]>([]);
  const [categories, setCategories] = useState<CatalogCategoryDto[]>([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || scope === 'ALL') return;
    const controller = new AbortController();
    let active = true;

    setIsLoading(true);
    setError(null);

    const load = async () => {
      try {
        if (scope === 'CATEGORIES') {
          const result = await dataProvider.getCatalogCategories({ signal: controller.signal });
          if (active) setCategories(result);
          return;
        }

        const result = await dataProvider.getCatalogProducts(
          {
            page,
            limit: PRODUCT_PAGE_SIZE,
            search: search.trim() || undefined,
          },
          { signal: controller.signal },
        );
        if (!active) return;

        const visibleIds = new Set(result.items.map((item) => item.id));
        const missingSelectedIds = selectedIds.filter((id) => !visibleIds.has(id)).slice(0, 50);
        const selectedProducts = missingSelectedIds.length
          ? (
              await dataProvider.getCatalogProducts(
                { ids: missingSelectedIds, limit: missingSelectedIds.length },
                { signal: controller.signal },
              )
            ).items
          : [];
        if (!active) return;

        setProducts(
          [
            ...selectedProducts.filter((item): item is CatalogProductDto => item !== null),
            ...result.items,
          ].filter(
            (item, index, items) =>
              items.findIndex((candidate) => candidate.id === item.id) === index,
          ),
        );
        setTotalProducts(result.total);
      } catch (loadError: unknown) {
        if (!active || controller.signal.aborted) return;
        setError(
          loadError instanceof Error ? loadError.message : 'Không thể tải danh sách sản phẩm / danh mục.',
        );
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [dataProvider, isOpen, page, scope, search, selectedIds]);

  return {
    products,
    categories: search.trim()
      ? categories.filter((category) =>
          category.name.toLowerCase().includes(search.trim().toLowerCase()),
        )
      : categories,
    totalProducts,
    pageSize: PRODUCT_PAGE_SIZE,
    isLoading,
    error,
  };
}
