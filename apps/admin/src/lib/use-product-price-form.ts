'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AdminProduct, ProductStatus } from '@/types/dashboard-view';
import { formatThousandSeparated, parseNumberString } from './formatters';
import { validateCatalogPriceInput } from './catalog-pricing';

export function useProductPriceForm(product: AdminProduct | null) {
  const [priceInput, setPriceInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProductStatus>('DISABLED');
  const [initialState, setInitialState] = useState({
    price: 0,
    title: '',
    description: '',
    status: 'DISABLED' as ProductStatus,
  });
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [currentVersion, setCurrentVersion] = useState(1);
  const previousProductId = useRef<string | null>(null);

  useEffect(() => {
    if (!product) {
      previousProductId.current = null;
      return;
    }
    const isDifferentProduct = previousProductId.current !== product.id;
    previousProductId.current = product.id;
    if (isDifferentProduct) {
      const price = product.salePriceVnd || 0;
      const title = product.customTitle || product.title || '';
      const descriptionValue = product.description || '';
      const nextStatus: ProductStatus = product.isPublished ? 'ACTIVE' : 'DISABLED';
      setPriceInput(price > 0 ? formatThousandSeparated(price) : '');
      setCustomTitle(title);
      setDescription(descriptionValue);
      setStatus(nextStatus);
      setInitialState({ price, title, description: descriptionValue, status: nextStatus });
      setCurrentVersion(product.version || 1);
      setError(null);
      setTitleError(null);
      return;
    }
    if (product.version && product.version > currentVersion) setCurrentVersion(product.version);
  }, [product, currentVersion]);

  const currentNumericPrice = parseNumberString(priceInput);
  const isDirty =
    currentNumericPrice !== initialState.price ||
    customTitle !== initialState.title ||
    description !== initialState.description ||
    status !== initialState.status;

  const handlePriceChange = useCallback((raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setPriceInput('');
      setError(null);
      return;
    }
    const value = parseInt(cleaned, 10);
    setPriceInput(formatThousandSeparated(value));
    setError(value <= 0 ? 'Giá bán mục tiêu phải là số nguyên dương lớn hơn 0' : null);
  }, []);

  const resetForm = useCallback(() => {
    setPriceInput(initialState.price > 0 ? formatThousandSeparated(initialState.price) : '');
    setCustomTitle(initialState.title);
    setDescription(initialState.description);
    setStatus(initialState.status);
    setError(null);
    setTitleError(null);
  }, [initialState]);

  const validate = useCallback(() => {
    setTitleError(null);
    const validationError = validateCatalogPriceInput({
      price: priceInput.trim() === '' ? null : currentNumericPrice,
      title: customTitle,
      status,
    });
    if (!validationError) return null;
    if (!customTitle.trim()) setTitleError(validationError);
    else setError(validationError);
    return validationError;
  }, [customTitle, currentNumericPrice, priceInput, status]);

  return useMemo(
    () => ({
      priceInput,
      setPriceInput,
      customTitle,
      setCustomTitle,
      description,
      setDescription,
      status,
      setStatus,
      initialState,
      currentNumericPrice,
      currentVersion,
      setCurrentVersion,
      setInitialState,
      isDirty,
      error,
      setError,
      titleError,
      setTitleError,
      handlePriceChange,
      resetForm,
      validate,
    }),
    [
      customTitle,
      currentNumericPrice,
      currentVersion,
      description,
      error,
      handlePriceChange,
      initialState,
      isDirty,
      priceInput,
      resetForm,
      status,
      titleError,
      validate,
    ],
  );
}
