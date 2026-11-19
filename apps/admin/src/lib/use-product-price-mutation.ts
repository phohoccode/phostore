'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminProduct } from '@/types/dashboard-view';
import type { CatalogDataProvider } from './admin-data/catalog';
import { friendlyError } from './admin-feedback';
import type { ProductSaveInput } from '@/components/products/types';

type PriceForm = {
  priceInput: string;
  customTitle: string;
  description: string;
  status: ProductSaveInput['status'];
  currentNumericPrice: number;
  validate: () => string | null;
};

export function useProductPriceMutation(options: {
  product: AdminProduct | null;
  form: PriceForm;
  currentVersion: number;
  setCurrentVersion: (version: number) => void;
  isSaving: boolean;
  dataProvider: Pick<CatalogDataProvider, 'uploadCatalogProductImage' | 'removeCatalogProductImage'>;
  onSave: (productId: string, data: ProductSaveInput) => Promise<void> | void;
  onImageUpdated?: (productId: string, newImageUrl: string | null, newVersion: number) => void;
}) {
  const { product, form, currentVersion, setCurrentVersion, dataProvider, onSave, onImageUpdated } =
    options;
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(
    product?.websiteImageUrl || null,
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isDeletingImage, setIsDeletingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageSuccess, setImageSuccess] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);
  const submitLock = useRef(false);

  useEffect(() => {
    if (!product) return;
    setCurrentImageUrl(product.websiteImageUrl || null);
    setImageError(null);
    setImageSuccess(null);
    setShowDeleteConfirm(false);
    setIsDragging(false);
    setSubmitError(null);
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setPreviewUrl(null);
  }, [product?.id]);

  useEffect(() => {
    if (product?.websiteImageUrl !== undefined) setCurrentImageUrl(product.websiteImageUrl || null);
  }, [product?.id, product?.version, product?.websiteImageUrl]);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const handleFileSelect = useCallback(
    async (file: File) => {
      setImageError(null);
      setImageSuccess(null);
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
      if (
        (!allowedTypes.includes(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) ||
        file.size > 5 * 1024 * 1024
      ) {
        setImageError(
          file.size > 5 * 1024 * 1024
            ? 'Dung lượng ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.'
            : 'Chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WebP.',
        );
        return;
      }
      if (!product) return;
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = URL.createObjectURL(file);
      setPreviewUrl(previewRef.current);
      setIsUploadingImage(true);
      try {
        const result = await dataProvider.uploadCatalogProductImage(
          product.id,
          currentVersion,
          file,
        );
        setCurrentVersion(result.version);
        setCurrentImageUrl(result.websiteImageUrl);
        setImageSuccess('Đã cập nhật ảnh đại diện Website thành công.');
        onImageUpdated?.(product.id, result.websiteImageUrl, result.version);
      } catch (error: unknown) {
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
        setPreviewUrl(null);
        setImageError(friendlyError(error, 'generic') || 'Tải ảnh lên thất bại. Vui lòng thử lại.');
      } finally {
        setIsUploadingImage(false);
      }
    },
    [currentVersion, dataProvider, onImageUpdated, product, setCurrentVersion],
  );

  const handleDeleteImage = useCallback(async () => {
    if (!product || isDeletingImage) return;
    setIsDeletingImage(true);
    setImageError(null);
    setImageSuccess(null);
    try {
      const result = await dataProvider.removeCatalogProductImage(product.id, currentVersion);
      setCurrentVersion(result.version);
      setCurrentImageUrl(null);
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
      setPreviewUrl(null);
      setShowDeleteConfirm(false);
      setImageSuccess('Đã gỡ ảnh đại diện khỏi Website.');
      onImageUpdated?.(product.id, null, result.version);
    } catch (error: unknown) {
      setImageError(friendlyError(error, 'generic') || 'Gỡ ảnh thất bại. Vui lòng thử lại.');
    } finally {
      setIsDeletingImage(false);
    }
  }, [currentVersion, dataProvider, isDeletingImage, onImageUpdated, product, setCurrentVersion]);

  const submit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!product || options.isSaving || submitLock.current) return;
      setSubmitError(null);
      if (form.validate()) return;
      const finalPrice = form.currentNumericPrice > 0 ? form.currentNumericPrice : null;
      submitLock.current = true;
      try {
        await onSave(product.id, {
          salePriceVnd: finalPrice,
          customTitle: form.customTitle.trim(),
          description: form.description.trim(),
          status: form.status,
          version: currentVersion,
        });
      } catch (error: unknown) {
        setSubmitError(friendlyError(error, 'productSave'));
      } finally {
        submitLock.current = false;
      }
    },
    [currentVersion, form, onSave, options.isSaving, product],
  );

  return {
    currentImageUrl,
    previewUrl,
    isUploadingImage,
    isDeletingImage,
    imageError,
    setImageError,
    imageSuccess,
    setImageSuccess,
    showDeleteConfirm,
    setShowDeleteConfirm,
    isDragging,
    setIsDragging,
    submitError,
    setSubmitError,
    fileInputRef,
    handleFileSelect,
    handleDeleteImage,
    submit,
  };
}
