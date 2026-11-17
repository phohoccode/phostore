'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Info,
  Sparkles,
  Lock,
  Tag,
  FileText,
  Power,
  RotateCcw,
  Loader2,
  Image as ImageIcon,
  UploadCloud,
  Trash2,
  Layers,
  Mail,
  Timer,
  Users,
} from 'lucide-react';
import { AdminProduct, ProductStatus } from '@/types/dashboard-view';
import { friendlyError } from '@/lib/admin-feedback';
import { useAdminDataProvider } from '@/lib/auth-context';
import {
  formatCurrencyVnd,
  formatThousandSeparated,
  parseNumberString,
  formatDateTimeVi,
} from '@/lib/formatters';
import { SupplierStockBadge, SupplierBadge, ProductTypeBadge } from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { Portal } from './Portal';
import { useScrollLock } from '@/lib/scroll-lock';
import { getCatalogPricingState, validateCatalogPriceInput } from '@/lib/catalog-pricing';
import type { ProductSaveInput } from './products/types';

interface ProductPriceDrawerProps {
  product: AdminProduct | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    productId: string,
    data: ProductSaveInput,
  ) => Promise<void> | void;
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

  // Form fields
  const [priceInput, setPriceInput] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [status, setStatus] = useState<ProductStatus>('DISABLED');

  // Initial state tracking for dirty check
  const [initialState, setInitialState] = useState({
    price: 0,
    title: '',
    description: '',
    status: 'DISABLED' as ProductStatus,
  });

  // Version tracking (synced on image mutation or product prop change)
  const [currentVersion, setCurrentVersion] = useState<number>(1);

  // Website image states
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isDeletingImage, setIsDeletingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageSuccess, setImageSuccess] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const previewRef = React.useRef<string | null>(null);
  const prevProductIdRef = React.useRef<string | null>(null);

  // UI state
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLock = React.useRef(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // Initialize form when product opens or product id changes
  useEffect(() => {
    if (product) {
      const isDifferentProduct = prevProductIdRef.current !== product.id;
      prevProductIdRef.current = product.id;

      if (isDifferentProduct) {
        const pPrice = product.salePriceVnd || 0;
        const pTitle = product.customTitle || product.title || '';
        const pDesc = product.description || '';
        const pStatus: ProductStatus = product.isPublished ? 'ACTIVE' : 'DISABLED';

        setPriceInput(pPrice > 0 ? formatThousandSeparated(pPrice) : '');
        setCustomTitle(pTitle);
        setDescription(pDesc);
        setStatus(pStatus);

        setInitialState({
          price: pPrice,
          title: pTitle,
          description: pDesc,
          status: pStatus,
        });

        setCurrentVersion(product.version || 1);
        setCurrentImageUrl(product.websiteImageUrl || null);
        if (previewRef.current) {
          URL.revokeObjectURL(previewRef.current);
          previewRef.current = null;
        }
        setPreviewUrl(null);
        setImageError(null);
        setImageSuccess(null);
        setShowDeleteConfirm(false);
        setIsDragging(false);

        setError(null);
        setTitleError(null);
        setSubmitError(null);
        setShowDiscardConfirm(false);
      } else {
        // Same product updated (e.g. version or image update)
        if (product.version && product.version > currentVersion) {
          setCurrentVersion(product.version);
        }
        if (product.websiteImageUrl !== undefined) {
          setCurrentImageUrl(product.websiteImageUrl);
        }
      }
    } else {
      prevProductIdRef.current = null;
    }
  }, [product, currentVersion]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
    };
  }, []);

  // Dirty check: has the user made any modifications?
  const currentNumericPrice = parseNumberString(priceInput);
  const isDirty =
    currentNumericPrice !== initialState.price ||
    customTitle !== initialState.title ||
    description !== initialState.description ||
    status !== initialState.status;

  // Handle request to close
  const handleRequestClose = React.useCallback(() => {
    if (isSaving) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
    } else {
      onClose();
    }
  }, [isDirty, isSaving, onClose]);

  // Keyboard Escape listener
  useScrollLock(isOpen);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else {
          handleRequestClose();
        }
      }
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, showDiscardConfirm, handleRequestClose]);

  if (!isOpen || !product) return null;

  const cost = product.supplierCostVnd;
  const pricing = getCatalogPricingState(product, currentNumericPrice || null);
  const isUnpriced = pricing.isUnpriced;
  const isValidNumber = pricing.isValid;
  const profitMargin = pricing.profit;
  const profitMarginPercent = pricing.marginPercent;
  const isLossMaking = pricing.isLossMaking;

  const handlePriceChange = (raw: string) => {
    // Only accept numeric digits
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setPriceInput('');
      setError(null);
      return;
    }
    const num = parseInt(cleaned, 10);
    setPriceInput(formatThousandSeparated(num));

    if (num <= 0) {
      setError('Giá bán mục tiêu phải là số nguyên dương lớn hơn 0');
    } else {
      setError(null);
    }
  };

  const handleFileSelect = async (file: File) => {
    setImageError(null);
    setImageSuccess(null);

    // Validate format: JPG, PNG, WebP
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const hasValidExt = /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!allowedTypes.includes(file.type) && !hasValidExt) {
      setImageError('Chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WebP.');
      return;
    }

    // Validate size: max 5MB (5 * 1024 * 1024 bytes)
    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setImageError('Dung lượng ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.');
      return;
    }

    if (!product) return;

    // Create local object URL for instant preview
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
    }
    const objectUrl = URL.createObjectURL(file);
    previewRef.current = objectUrl;
    setPreviewUrl(objectUrl);

    setIsUploadingImage(true);
    try {
      const res = await dataProvider.uploadCatalogProductImage(product.id, currentVersion, file);
      setCurrentVersion(res.version);
      setCurrentImageUrl(res.websiteImageUrl);
      setImageSuccess('Đã cập nhật ảnh đại diện Website thành công.');
      onImageUpdated?.(product.id, res.websiteImageUrl, res.version);
    } catch (err: unknown) {
      // Revert preview on failure so user knows it wasn't saved
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
      setPreviewUrl(null);
      setImageError(friendlyError(err, 'generic') || 'Tải ảnh lên thất bại. Vui lòng thử lại.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleDeleteImage = async () => {
    if (!product || isDeletingImage) return;
    setIsDeletingImage(true);
    setImageError(null);
    setImageSuccess(null);

    try {
      const res = await dataProvider.removeCatalogProductImage(product.id, currentVersion);
      setCurrentVersion(res.version);
      setCurrentImageUrl(null);
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
      setPreviewUrl(null);
      setShowDeleteConfirm(false);
      setImageSuccess('Đã gỡ ảnh đại diện khỏi Website.');
      onImageUpdated?.(product.id, null, res.version);
    } catch (err: unknown) {
      setImageError(friendlyError(err, 'generic') || 'Gỡ ảnh thất bại. Vui lòng thử lại.');
    } finally {
      setIsDeletingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || submitLock.current) return;
    setTitleError(null);
    setSubmitError(null);
    const validationError = validateCatalogPriceInput({
      price: priceInput.trim() === '' ? null : currentNumericPrice,
      title: customTitle,
      status,
    });
    if (validationError) {
      if (!customTitle.trim()) setTitleError(validationError);
      else setError(validationError);
      return;
    }

    const finalPrice = isValidNumber && currentNumericPrice > 0 ? currentNumericPrice : null;

    submitLock.current = true;
    try {
      await onSave(product.id, {
        salePriceVnd: finalPrice,
        customTitle: customTitle.trim(),
        description: description.trim(),
        status,
        version: currentVersion,
      });
    } catch (err: unknown) {
      setSubmitError(friendlyError(err, 'productSave'));
    } finally {
      submitLock.current = false;
    }
  };

  return (
    <Portal>
      <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
        {/* Backdrop */}
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          onClick={handleRequestClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-md h-[90vh] sm:h-full max-h-[90vh] sm:max-h-full bg-white dark:bg-slate-900 shadow-2xl dark:shadow-[-20px_0_50px_rgba(0,0,0,0.85)] flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 dark:ring-1 dark:ring-white/10 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {isUnpriced ? 'Thiết lập sản phẩm mới' : 'Chỉnh sửa sản phẩm'}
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
                  className="p-1.5 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all hover:scale-105 active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            {isLoading ? (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <DrawerDetailLoadingSkeleton type="form" />
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="flex-1 flex flex-col min-h-0 overflow-hidden"
              >
                {/* Scrollable content area */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5 min-h-0">
                  {/* Version 409 Conflict Banner */}
                  {conflictError && (
                    <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 ring-1 ring-rose-200 dark:ring-rose-900/40 space-y-2 text-xs text-rose-950 dark:text-rose-200 animate-fade-in">
                      <div className="flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-300">
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                        <span>Xung đột phiên bản dữ liệu</span>
                      </div>
                      <p className="text-rose-800 dark:text-rose-300 text-[11px] leading-relaxed">{conflictError}</p>
                      {onRefetchLatest && (
                        <button
                          type="button"
                          onClick={onRefetchLatest}
                          className="mt-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 font-semibold text-[11px] transition-colors"
                        >
                          Tải bản mới nhất
                        </button>
                      )}
                    </div>
                  )}

                  {submitError && (
                    <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                      {submitError}
                    </p>
                  )}

                  {/* Onboarding State Banner for newly synced unpriced products */}
                  {isUnpriced && (
                    <div className="p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 ring-1 ring-amber-200/60 dark:ring-amber-900/40 space-y-1.5 text-xs text-amber-950 dark:text-amber-200">
                      <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-300">
                        <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>Sản phẩm mới đồng bộ — Chưa thiết lập giá</span>
                      </div>
                      <p className="text-amber-800 dark:text-amber-300 text-[11px] leading-relaxed">
                        Sản phẩm đang <strong>Tạm ẩn</strong>. Đặt giá hợp lệ rồi bật bán.
                      </p>
                    </div>
                  )}

                  {/* Supplier price increase warning if any */}
                  {product.supplierPriceChangeNote && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">{product.supplierPriceChangeNote}</span>
                        {product.marginWarning && (
                          <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                            {product.marginWarning}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Supplier Cost Reference Box (Admin Only) */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                        Giá vốn nhập từ{' '}
                        {product.supplier?.title ||
                          (product.supplierId === 'canboso' ? 'CanBoSo' : 'SumiStore')}
                        :
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {formatCurrencyVnd(cost, 'Chưa xác định')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800 gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Tồn kho khả dụng từ nguồn:</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {product.availableStock !== null
                          ? `${product.availableStock} sản phẩm`
                          : 'Chưa xác minh'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800 gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Trạng thái nguồn hàng:</span>
                      <SupplierStockBadge
                        stale={
                          product.warnings?.includes('SUPPLIER_DATA_STALE') ||
                          Boolean(
                            product.supplierAvailability?.checkedAt &&
                            product.lastSyncedAt &&
                            Date.parse(product.supplierAvailability.checkedAt) >=
                              Date.parse(product.lastSyncedAt) &&
                            product.supplierAvailability.freshness === 'STALE',
                          )
                        }
                        status={
                          product.stockStatus ??
                          (product.availableStock === 0
                            ? 'OUT_OF_STOCK'
                            : product.availableStock !== null
                              ? 'IN_STOCK'
                              : 'UNKNOWN')
                        }
                        availableStock={product.availableStock}
                        checkedAt={product.supplierAvailability?.checkedAt || product.lastSyncedAt}
                        reason={product.supplierAvailability?.reason}
                      />
                    </div>
                    {product.lastSyncedAt && (
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500">
                        <span>Cập nhật nguồn lúc:</span>
                        <span>{formatDateTimeVi(product.lastSyncedAt)}</span>
                      </div>
                    )}
                  </div>

                  {/* Multi-Supplier Info & Purchase Requirements Card */}
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 shadow-xs space-y-2.5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
                        Nguồn hàng & Định dạng gói
                      </span>
                      <SupplierBadge
                        supplierId={product.supplierId || product.supplier?.id || 'sumistore'}
                        supplierTitle={product.supplier?.title}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <span className="text-slate-400 dark:text-slate-500 text-[11px] block">Loại sản phẩm:</span>
                        <div className="mt-0.5">
                          <ProductTypeBadge productType={product.productType} />
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400 dark:text-slate-500 text-[11px] block">
                          Mã nguồn (Source ID):
                        </span>
                        <span className="font-mono text-slate-700 dark:text-slate-300 text-xs font-medium truncate block mt-0.5">
                          {product.supplier?.externalId || '—'}
                        </span>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <span className="text-slate-400 dark:text-slate-500 text-[11px] block mb-1">
                        Yêu cầu thu thập từ khách:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {product.purchaseRequirements?.customerEmail && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                            <Mail aria-hidden="true" className="w-3 h-3" /> Email nhận hàng
                          </span>
                        )}
                        {product.purchaseRequirements?.slotMonths && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            <Timer aria-hidden="true" className="w-3 h-3" /> Số tháng (
                            {product.purchaseRequirements.allowedMonths?.join(', ') || '1'}m)
                          </span>
                        )}
                        {product.purchaseRequirements?.customerAccounts && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                            <Users aria-hidden="true" className="w-3 h-3" /> Danh sách tài khoản
                          </span>
                        )}
                        {!product.purchaseRequirements?.customerEmail &&
                          !product.purchaseRequirements?.slotMonths &&
                          !product.purchaseRequirements?.customerAccounts && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                              Không yêu cầu thông tin phụ (Giao hàng tự động)
                            </span>
                          )}
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-normal pt-1 border-t border-slate-50 dark:border-slate-800">
                      Thông tin định dạng nguồn do đối tác cung ứng xác định (read-only) và được
                      đồng bộ tự động.
                    </p>
                  </div>

                  {/* Usage Instructions & Warranty Policy (if provided by supplier contract) */}
                  {(product.usageInstructions || product.warrantyPolicy) && (
                    <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                      <span className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 text-[11px]">
                        <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                        Chính sách & Hướng dẫn từ nguồn
                      </span>
                      {product.usageInstructions && (
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
                            Hướng dẫn sử dụng:
                          </span>
                          <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 leading-relaxed font-sans">
                            {product.usageInstructions}
                          </p>
                        </div>
                      )}
                      {product.warrantyPolicy && (
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
                            Chính sách bảo hành:
                          </span>
                          <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 leading-relaxed font-sans">
                            {product.warrantyPolicy}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Price Input with thousand separators */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="sale-price-input"
                      className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider"
                    >
                      Giá bán cho khách (VND) <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="sale-price-input"
                        aria-invalid={!!error}
                        aria-describedby={error ? 'sale-price-error' : undefined}
                        type="text"
                        inputMode="numeric"
                        value={priceInput}
                        onChange={(e) => handlePriceChange(e.target.value)}
                        placeholder="Ví dụ: 290.000"
                        className={`w-full px-4 py-2.5 rounded-xl border text-base font-bold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 transition-colors ${
                          error ? 'border-rose-300 dark:border-rose-700 bg-rose-50/30 dark:bg-rose-950/30' : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                        }`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 dark:text-slate-500">
                        ₫
                      </span>
                    </div>
                    {error ? (
                      <p
                        id="sale-price-error"
                        role="alert"
                        className="text-[11px] text-rose-600 dark:text-rose-400 font-medium"
                      >
                        {error}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        Số tiền thực thu: {formatCurrencyVnd(currentNumericPrice)}
                      </p>
                    )}
                  </div>

                  {/* Margin Calculation Preview Card */}
                  <div className="space-y-3 p-4 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/50 shadow-xs">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                      <TrendingUp className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                      Dự kiến lợi nhuận
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">Lợi nhuận gộp/đơn:</span>
                        <div
                          className={`text-sm font-bold mt-0.5 ${
                            profitMargin !== null && profitMargin > 0
                              ? 'text-brand-700 dark:text-brand-400'
                              : profitMargin === 0
                                ? 'text-slate-700 dark:text-slate-300'
                                : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatCurrencyVnd(profitMargin, 'Chưa xác định')}
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">Tỷ suất lợi nhuận:</span>
                        <div
                          className={`text-sm font-bold mt-0.5 ${
                            Number(profitMarginPercent) > 0 ? 'text-brand-700 dark:text-brand-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {profitMarginPercent === null
                            ? 'Chưa xác định'
                            : `${profitMarginPercent}%`}
                        </div>
                      </div>
                    </div>

                    {isLossMaking && (
                      <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-[11px] text-rose-800 dark:text-rose-300 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        <span>
                          Cảnh báo bán lỗ: Giá bán mới thấp hơn hoặc bằng giá vốn (
                          {formatCurrencyVnd(cost)}).
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Quick Price Suggestions based on Margin */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">Gợi ý tỷ suất:</span>
                    <div className="flex flex-wrap gap-2">
                      {[15, 20, 25, 30].map((margin) => {
                        const targetPrice =
                          cost === null ? null : Math.ceil(cost / (1 - margin / 100) / 1000) * 1000;
                        return (
                          <button
                            key={margin}
                            type="button"
                            disabled={targetPrice === null || isSaving}
                            onClick={() => {
                              if (targetPrice !== null) handlePriceChange(targetPrice.toString());
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                          >
                            +{margin}% ({formatCurrencyVnd(targetPrice, 'Chưa xác định')})
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Website Product Image Section (Card-Based Admin UI) */}
                  <div className="space-y-3 p-4 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/50 shadow-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                        <ImageIcon className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                        Ảnh sản phẩm
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Ảnh đại diện hiển thị trên trang chủ và chi tiết sản phẩm Website. Bot
                      Telegram không sử dụng ảnh này.
                    </p>

                    {/* Feedback banners */}
                    {imageError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-[11px] text-rose-700 dark:text-rose-400 flex items-center justify-between animate-fade-in">
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                          <span>{imageError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setImageError(null)}
                          aria-label="Đóng thông báo lỗi"
                          className="text-rose-500 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-200 p-0.5"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {imageSuccess && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center justify-between animate-fade-in">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span>{imageSuccess}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setImageSuccess(null)}
                          aria-label="Đóng thông báo thành công"
                          className="text-emerald-500 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-200 p-0.5"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Hidden file input */}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      aria-label="Chọn ảnh sản phẩm từ thiết bị"
                      onChange={(e) => {
                        if (e.target.files?.[0]) handleFileSelect(e.target.files[0]);
                        e.target.value = '';
                      }}
                    />

                    {/* Preview or Dropzone */}
                    {previewUrl || currentImageUrl ? (
                      <div className="space-y-2.5">
                        <div className="relative rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800 aspect-16/10 flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={previewUrl || currentImageUrl!}
                            alt={product.title}
                            className={`w-full h-full object-cover transition-opacity duration-200 ${
                              isUploadingImage ? 'opacity-40' : 'opacity-100'
                            }`}
                          />
                          {isUploadingImage && (
                            <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs flex flex-col items-center justify-center gap-1.5 text-white">
                              <Loader2 className="w-6 h-6 animate-spin text-white" />
                              <span className="text-xs font-semibold">Đang tải ảnh lên...</span>
                            </div>
                          )}
                        </div>

                        {!showDeleteConfirm ? (
                          <div className="flex items-center justify-between gap-2 pt-0.5 sm:flex-row flex-col">
                            <span className="text-[11px] text-slate-400 dark:text-slate-500">
                              JPG, PNG, WebP · Tối đa 5 MB
                            </span>
                            <div className="flex items-center gap-2 sm:w-auto w-full">
                              <button
                                type="button"
                                disabled={isUploadingImage || isDeletingImage}
                                onClick={() => fileInputRef.current?.click()}
                                className="px-2.5 flex-1 whitespace-nowrap justify-center py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                              >
                                <UploadCloud className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                                Thay ảnh
                              </button>
                              <button
                                type="button"
                                disabled={isUploadingImage || isDeletingImage}
                                onClick={() => setShowDeleteConfirm(true)}
                                className="px-2.5 flex-1 whitespace-nowrap justify-center py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-800 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Xóa ảnh
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs flex items-center justify-between gap-2">
                            <span className="text-rose-800 dark:text-rose-300 font-medium text-[11px]">
                              Xác nhận gỡ ảnh này?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isDeletingImage}
                                onClick={() => setShowDeleteConfirm(false)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                              >
                                Hủy
                              </button>
                              <button
                                type="button"
                                disabled={isDeletingImage}
                                onClick={handleDeleteImage}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 flex items-center gap-1"
                              >
                                {isDeletingImage ? (
                                  <>
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    Đang gỡ...
                                  </>
                                ) : (
                                  'Gỡ ảnh'
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDragging(true);
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDragging(false);
                          if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
                        }}
                        onClick={() => fileInputRef.current?.click()}
                        className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${
                          isDragging
                            ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/40'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="flex flex-col items-center justify-center space-y-1.5">
                          <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500 shadow-xs">
                            <UploadCloud className="w-5 h-5 text-brand-600 dark:text-brand-400" />
                          </div>
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            Kéo thả hoặc{' '}
                            <span className="text-brand-600 dark:text-brand-400 hover:underline">chọn ảnh từ máy</span>
                          </div>
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            Định dạng JPG, PNG hoặc WebP · Tối đa 5 MB
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Custom Title for Bot Display */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <label
                      htmlFor="custom-title-input"
                      className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5"
                    >
                      <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                      Tên hiển thị
                    </label>
                    <input
                      id="custom-title-input"
                      aria-invalid={!!titleError}
                      aria-describedby={titleError ? 'product-title-error' : undefined}
                      maxLength={300}
                      type="text"
                      value={customTitle}
                      onChange={(e) => {
                        setCustomTitle(e.target.value);
                        setTitleError(null);
                      }}
                      placeholder="Nhập tên thân thiện cho khách..."
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 transition-colors"
                    />
                    {titleError && (
                      <p id="product-title-error" role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                        {titleError}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Tên ngắn gọn giúp khách hàng dễ chọn gói
                    </p>
                  </div>

                  {/* Product Description */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="desc-input"
                        className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                        Mô tả chi tiết quyền lợi & bảo hành
                      </label>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                        {description.length.toLocaleString('vi-VN')} / 10.000 ký tự
                      </span>
                    </div>
                    <textarea
                      id="desc-input"
                      maxLength={10000}
                      rows={7}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Nhập mô tả sản phẩm, quyền lợi bảo hành, lưu ý sử dụng (hỗ trợ định dạng Markdown)..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 transition-colors min-h-[160px] resize-y leading-relaxed font-mono"
                    />
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Hỗ trợ cú pháp Markdown (# tiêu đề, - gạch đầu dòng, **in đậm**) hiển thị trực
                      tiếp trên Website.
                    </p>
                  </div>

                  {/* Active / Publish Toggle */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Power className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                        Trạng thái mở bán trên Bot
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {status === 'ACTIVE'
                          ? 'Khách hàng có thể bấm mua gói này'
                          : 'Gói này đang ẩn trên danh mục bot'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setStatus(status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                        status === 'ACTIVE'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {status === 'ACTIVE' ? 'Đang bán' : 'Tạm ẩn'}
                    </button>
                  </div>

                  {/* Dirty warning notice if user changed values */}
                  {isDirty && (
                    <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between">
                      <span>Bạn có thay đổi chưa lưu.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPriceInput(
                            initialState.price > 0
                              ? formatThousandSeparated(initialState.price)
                              : '',
                          );
                          setCustomTitle(initialState.title);
                          setDescription(initialState.description);
                          setStatus(initialState.status);
                          setError(null);
                          setTitleError(null);
                          setSubmitError(null);
                        }}
                        className="text-brand-700 dark:text-brand-400 hover:underline inline-flex items-center gap-1 font-medium"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Khôi phục
                      </button>
                    </div>
                  )}
                </div>

                {/* Fixed Sticky Footer (Always Visible at Bottom) */}
                <div className="p-4 sm:px-5 border-t border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleRequestClose}
                    disabled={isSaving}
                    className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isSaving ||
                      (status === 'ACTIVE' && (!isValidNumber || currentNumericPrice <= 0))
                    }
                    className="flex-1 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors flex items-center justify-center gap-2"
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

            {/* Confirm Discard Modal Overlay */}
            {showDiscardConfirm && (
              <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-dialog-backdrop">
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xl max-w-sm w-full space-y-3 animate-dialog-modal">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-800/60">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Hủy bỏ thay đổi chưa lưu?</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Các thông tin giá bán và mô tả bạn vừa chỉnh sửa sẽ bị hủy và không được lưu.
                      Bạn có chắc muốn đóng?
                    </p>
                  </div>
                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDiscardConfirm(false)}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                    >
                      Tiếp tục sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDiscardConfirm(false);
                        onClose();
                      }}
                      className="flex-1 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white shadow-xs transition-colors"
                    >
                      Hủy thay đổi
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
