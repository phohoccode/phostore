'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { X, Loader2 } from 'lucide-react';
import { AdminProduct } from '@/types/dashboard-view';
import { useAdminDataProvider } from '@/lib/auth-context';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { Portal } from './Portal';
import { useScrollLock } from '@/lib/scroll-lock';
import { getCatalogPricingState } from '@/lib/catalog-pricing';
import type { ProductSaveInput } from './products/types';
import { useProductPriceForm } from '@/lib/use-product-price-form';
import { useProductPriceMutation } from '@/lib/use-product-price-mutation';
import {
  ProductPriceConflictPanel,
  ProductPriceOnboardingPanel,
  SupplierPriceWarningPanel,
} from './product-price-panels';
import { ProductSupplierSections } from './ProductPriceSupplierSections';
import { ProductPricePricingSection } from './ProductPricePricingSection';
import { ProductPriceImageSection } from './ProductPriceImageSection';
import { ProductPriceContentSection, ProductPriceDiscardModal } from './ProductPriceContentSection';

interface ProductPriceDrawerProps {
  product: AdminProduct | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (productId: string, data: ProductSaveInput) => Promise<void> | void;
  isLoading?: boolean;
  isSaving?: boolean;
  conflictError?: string | null;
  onRefetchLatest?: () => void;
  onImageUpdated?: (productId: string, newImageUrl: string | null, newVersion: number) => void;
}

export function ProductPriceDrawer({
  product,
  isOpen,
  onClose,
  onSave,
  isLoading = false,
  isSaving = false,
  conflictError = null,
  onRefetchLatest,
  onImageUpdated,
}: ProductPriceDrawerProps) {
  const dataProvider = useAdminDataProvider();
  const form = useProductPriceForm(product);
  const {
    priceInput,
    customTitle,
    setCustomTitle,
    description,
    setDescription,
    status,
    setStatus,
    currentNumericPrice,
    currentVersion,
    setCurrentVersion,
    isDirty,
    error,
    titleError,
    setTitleError,
    handlePriceChange,
    resetForm,
  } = form;

  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const handleClearDescription = () => {
    if (!description) return;
    if (description.length > 50) {
      if (!window.confirm('Bạn có chắc chắn muốn xóa toàn bộ mô tả sản phẩm này không?')) return;
    }
    setDescription('');
  };

  const mutation = useProductPriceMutation({
    product,
    form,
    currentVersion,
    setCurrentVersion,
    isSaving,
    dataProvider,
    onSave,
    onImageUpdated,
  });

  const handleRequestClose = useCallback(() => {
    if (isSaving) return;
    if (isDirty) setShowDiscardConfirm(true);
    else onClose();
  }, [isDirty, isSaving, onClose]);

  useScrollLock(isOpen);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        if (showDiscardConfirm) setShowDiscardConfirm(false);
        else handleRequestClose();
      }
    }
    if (isOpen) window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showDiscardConfirm, handleRequestClose]);

  if (!isOpen || !product) return null;

  const cost = product.supplierCostVnd;
  const pricing = getCatalogPricingState(product, currentNumericPrice || null);

  return (
    <Portal>
      <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          onClick={handleRequestClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-md h-[90vh] sm:h-full max-h-[90vh] sm:max-h-full bg-white dark:bg-slate-900 flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 rounded-none relative overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-none mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {pricing.isUnpriced ? 'Thiết lập sản phẩm mới' : 'Chỉnh sửa sản phẩm'}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                    Kho gốc: {product.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRequestClose}
                  aria-label="Đóng form chỉnh sửa"
                  className="control-icon text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {isLoading ? (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <DrawerDetailLoadingSkeleton type="form" />
              </div>
            ) : (
              <form
                onSubmit={mutation.submit}
                className="flex-1 flex flex-col min-h-0 overflow-hidden"
              >
                <div className="flex-1 overflow-y-auto p-5 space-y-5 min-h-0">
                  {conflictError && (
                    <ProductPriceConflictPanel
                      error={conflictError}
                      onRefetchLatest={onRefetchLatest}
                    />
                  )}
                  {mutation.submitError && (
                    <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                      {mutation.submitError}
                    </p>
                  )}
                  {pricing.isUnpriced && <ProductPriceOnboardingPanel />}
                  <SupplierPriceWarningPanel product={product} />

                  <ProductSupplierSections product={product} />

                  <ProductPricePricingSection
                    priceInput={priceInput}
                    currentNumericPrice={currentNumericPrice}
                    error={error}
                    cost={cost}
                    profitMargin={pricing.profit}
                    profitMarginPercent={pricing.marginPercent}
                    isLossMaking={pricing.isLossMaking}
                    isSaving={isSaving}
                    onPriceChange={handlePriceChange}
                  />

                  <ProductPriceImageSection
                    productTitle={product.title}
                    currentImageUrl={mutation.currentImageUrl}
                    previewUrl={mutation.previewUrl}
                    isUploadingImage={mutation.isUploadingImage}
                    isDeletingImage={mutation.isDeletingImage}
                    imageError={mutation.imageError}
                    imageSuccess={mutation.imageSuccess}
                    showDeleteConfirm={mutation.showDeleteConfirm}
                    isDragging={mutation.isDragging}
                    fileInputRef={mutation.fileInputRef}
                    onClearError={() => mutation.setImageError(null)}
                    onClearSuccess={() => mutation.setImageSuccess(null)}
                    onFileSelect={mutation.handleFileSelect}
                    onRequestDelete={() => mutation.setShowDeleteConfirm(true)}
                    onCancelDelete={() => mutation.setShowDeleteConfirm(false)}
                    onConfirmDelete={mutation.handleDeleteImage}
                    onDraggingChange={mutation.setIsDragging}
                  />

                  <ProductPriceContentSection
                    customTitle={customTitle}
                    description={description}
                    status={status}
                    titleError={titleError}
                    isDirty={isDirty}
                    onChangeTitle={(value) => {
                      setCustomTitle(value);
                      setTitleError(null);
                    }}
                    onChangeDescription={setDescription}
                    onClearDescription={handleClearDescription}
                    onToggleStatus={() => setStatus(status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE')}
                    onResetForm={() => {
                      resetForm();
                      mutation.setSubmitError(null);
                    }}
                  />
                </div>

                <div className="p-4 sm:px-5 border-t border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleRequestClose}
                    disabled={isSaving}
                    className="control flex-1 px-4 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors justify-center"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isSaving ||
                      (status === 'ACTIVE' && (!pricing.isValid || currentNumericPrice <= 0))
                    }
                    className="control flex-1 px-4 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang lưu...
                      </>
                    ) : (
                      'Lưu thay đổi'
                    )}
                  </button>
                </div>
              </form>
            )}

            {showDiscardConfirm && (
              <ProductPriceDiscardModal
                onContinueEditing={() => setShowDiscardConfirm(false)}
                onDiscard={() => {
                  setShowDiscardConfirm(false);
                  onClose();
                }}
              />
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
