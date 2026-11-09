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
} from 'lucide-react';
import { AdminProduct, ProductStatus } from '@/types/dashboard-view';
import { friendlyError } from '@/lib/admin-feedback';
import {
  formatCurrencyVnd,
  formatThousandSeparated,
  parseNumberString,
  formatDateTimeVi,
} from '@/lib/formatters';
import { SupplierStockBadge } from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { Portal } from './Portal';

interface ProductPriceDrawerProps {
  product: AdminProduct | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    productId: string,
    data: {
      salePriceVnd: number | null;
      customTitle?: string;
      description?: string;
      status?: ProductStatus;
      version?: number;
    }
  ) => Promise<void> | void;
  isLoading?: boolean;
  isSaving?: boolean;
  conflictError?: string | null;
  onRefetchLatest?: () => void;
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
}: ProductPriceDrawerProps) {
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

  // UI state
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLock = React.useRef(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // Initialize form when product opens
  useEffect(() => {
    if (product) {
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

      setError(null);
      setTitleError(null);
      setSubmitError(null);
      setShowDiscardConfirm(false);
    }
  }, [product]);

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
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, showDiscardConfirm, handleRequestClose]);

  if (!isOpen || !product) return null;

  const cost = product.supplierCostVnd;
  const isUnpriced = product.salePriceVnd === null;
  const isValidNumber = Number.isSafeInteger(currentNumericPrice) && currentNumericPrice > 0;
  const profitMargin = isValidNumber && cost !== null ? currentNumericPrice - cost : null;
  const profitMarginPercent =
    profitMargin !== null && currentNumericPrice > 0
      ? ((profitMargin / currentNumericPrice) * 100).toFixed(1)
      : null;
  const isLossMaking = isValidNumber && cost !== null && currentNumericPrice <= cost;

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || submitLock.current) return;
    setTitleError(null);
    setSubmitError(null);
    if (!customTitle.trim()) {
      setTitleError('Vui lòng nhập tên sản phẩm.');
      return;
    }
    if (!isValidNumber && priceInput.trim() !== '') {
      setError('Giá bán không hợp lệ. Vui lòng nhập số nguyên dương lớn hơn 0 hoặc để trống để chuyển về Chưa đặt giá.');
      return;
    }

    if (status === 'ACTIVE' && (!isValidNumber || currentNumericPrice <= 0)) {
      setError('Sản phẩm đang bật bán bắt buộc phải có giá bán hợp lệ (> 0).');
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
      });

    } catch (err: unknown) {
      setSubmitError(friendlyError(err, 'productSave'));
    } finally { submitLock.current = false; }
  };

  return (
    <Portal>
      <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
        onClick={handleRequestClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-md max-h-[90vh] sm:max-h-full sm:h-full bg-white shadow-2xl flex flex-col border-t border-slate-200 sm:border-t-0 sm:border-l sm:border-slate-200 rounded-t-2xl sm:rounded-none relative overflow-hidden">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col bg-slate-50/60 shrink-0">
            {/* Mobile Drag Handle Indicator */}
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
            <div className="flex items-center justify-between w-full">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    {isUnpriced ? 'Thiết lập sản phẩm mới' : 'Chỉnh sửa sản phẩm'}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                  Kho gốc: {product.title}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRequestClose}
                aria-label="Đóng form chỉnh sửa"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all hover:scale-105 active:scale-95"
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
            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Version 409 Conflict Banner */}
            {conflictError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 ring-1 ring-rose-200 space-y-2 text-xs text-rose-950 animate-fade-in">
                <div className="flex items-center gap-1.5 font-bold text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span>Xung đột phiên bản dữ liệu</span>
                </div>
                <p className="text-rose-800 text-[11px] leading-relaxed">
                  {conflictError}
                </p>
                {onRefetchLatest && (
                  <button
                    type="button"
                    onClick={onRefetchLatest}
                    className="mt-1 px-3 py-1.5 rounded-xl bg-white border border-rose-300 text-rose-700 hover:bg-rose-100 font-semibold text-[11px] transition-colors"
                  >
                    Tải bản mới nhất
                  </button>
                )}
              </div>
            )}

            {submitError && <p role="alert" className="text-xs text-rose-700">{submitError}</p>}

            {/* Onboarding State Banner for newly synced unpriced products */}
            {isUnpriced && (
              <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200/60 space-y-1.5 text-xs text-amber-950">
                <div className="flex items-center gap-1.5 font-bold text-amber-900">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>Sản phẩm mới đồng bộ — Chưa thiết lập giá</span>
                </div>
                <p className="text-amber-800 text-[11px] leading-relaxed">
                  Sản phẩm đang <strong>Tạm ẩn</strong>. Đặt giá hợp lệ rồi bật bán.
                </p>
              </div>
            )}

            {/* Supplier price increase warning if any */}
            {product.supplierPriceChangeNote && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">{product.supplierPriceChangeNote}</span>
                  {product.marginWarning && (
                    <p className="text-[11px] text-amber-800 mt-0.5">{product.marginWarning}</p>
                  )}
                </div>
              </div>
            )}

            {/* Supplier Cost Reference Box (Admin Only) */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  Giá vốn nhập từ SumiStore:
                </span>
                <span className="font-bold text-slate-900">
                  {formatCurrencyVnd(cost, 'Chưa xác định')}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 gap-2">
                <span className="text-slate-500">Tồn kho khả dụng từ nguồn:</span>
                <span className="font-semibold text-slate-700">
                  {product.availableStock !== null ? `${product.availableStock} sản phẩm` : 'Chưa xác minh'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 gap-2">
                <span className="text-slate-500">Trạng thái nguồn hàng:</span>
                <SupplierStockBadge
                    stale={product.warnings?.includes('SUPPLIER_DATA_STALE') || Boolean(product.supplierAvailability?.checkedAt && product.lastSyncedAt && Date.parse(product.supplierAvailability.checkedAt) >= Date.parse(product.lastSyncedAt) && product.supplierAvailability.freshness === 'STALE')}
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
                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 text-slate-400">
                  <span>Cập nhật nguồn lúc:</span>
                  <span>{formatDateTimeVi(product.lastSyncedAt)}</span>
                </div>
              )}
            </div>

            {/* Price Input with thousand separators */}
            <div className="space-y-1.5">
              <label
                htmlFor="sale-price-input"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wider"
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
                  className={`w-full px-4 py-2.5 rounded-xl border text-base font-bold text-slate-900 focus:bg-white focus:border-brand-500 transition-colors ${
                    error ? 'border-rose-300 bg-rose-50/30' : 'border-slate-300 bg-white'
                  }`}
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  ₫
                </span>
              </div>
              {error ? (
                <p id="sale-price-error" role="alert" className="text-[11px] text-rose-600 font-medium">{error}</p>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Số tiền thực thu: {formatCurrencyVnd(currentNumericPrice)}
                </p>
              )}
            </div>

            {/* Margin Calculation Preview Card */}
            <div className="space-y-3 p-4 rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wider">
                <TrendingUp className="w-4 h-4 text-brand-600" />
                Dự kiến lợi nhuận
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-400 text-[11px]">Lợi nhuận gộp/đơn:</span>
                  <div
                    className={`text-sm font-bold mt-0.5 ${
                      profitMargin !== null && profitMargin > 0
                        ? 'text-brand-700'
                        : profitMargin === 0
                        ? 'text-slate-700'
                        : 'text-rose-600'
                    }`}
                  >
                    {formatCurrencyVnd(profitMargin, 'Chưa xác định')}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-400 text-[11px]">Tỷ suất lợi nhuận:</span>
                  <div
                    className={`text-sm font-bold mt-0.5 ${
                      Number(profitMarginPercent) > 0
                        ? 'text-brand-700'
                        : 'text-rose-600'
                    }`}
                  >
                    {profitMarginPercent === null ? 'Chưa xác định' : `${profitMarginPercent}%`}
                  </div>
                </div>
              </div>

              {isLossMaking && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    Cảnh báo bán lỗ: Giá bán mới thấp hơn hoặc bằng giá vốn ({formatCurrencyVnd(cost)}).
                  </span>
                </div>
              )}
            </div>

            {/* Quick Price Suggestions based on Margin */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-slate-400 font-medium">Gợi ý tỷ suất:</span>
              <div className="flex flex-wrap gap-2">
                {[15, 20, 25, 30].map((margin) => {
                  const targetPrice = cost === null ? null : Math.ceil(cost / (1 - margin / 100) / 1000) * 1000;
                  return (
                    <button
                      key={margin}
                      type="button"
                      disabled={targetPrice === null || isSaving}
                      onClick={() => { if (targetPrice !== null) handlePriceChange(targetPrice.toString()); }}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-colors"
                    >
                      +{margin}% ({formatCurrencyVnd(targetPrice, 'Chưa xác định')})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Title for Bot Display */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <label
                htmlFor="custom-title-input"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5"
              >
                <Tag className="w-3.5 h-3.5 text-slate-400" />
                Tên hiển thị trên Bot Telegram
              </label>
              <input
                id="custom-title-input"
                aria-invalid={!!titleError}
                aria-describedby={titleError ? 'product-title-error' : undefined}
                maxLength={300}
                type="text"
                value={customTitle}
                onChange={(e) => { setCustomTitle(e.target.value); setTitleError(null); }}
                placeholder="Nhập tên thân thiện cho khách..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:bg-white focus:border-brand-500 transition-colors"
              />
              {titleError && <p id="product-title-error" role="alert" className="text-xs text-rose-600">{titleError}</p>}
              <p className="text-[11px] text-slate-400">
                Tên ngắn gọn giúp khách hàng dễ chọn gói trong menu bot.
              </p>
            </div>

            {/* Product Description */}
            <div className="space-y-1.5">
              <label
                htmlFor="desc-input"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                Mô tả chi tiết quyền lợi & bảo hành
              </label>
              <textarea
                id="desc-input"
                maxLength={10000}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ví dụ: Nâng cấp chính chủ email của bạn, bảo hành 12 tháng 1 đổi 1..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:bg-white focus:border-brand-500 transition-colors resize-none"
              />
            </div>

            {/* Active / Publish Toggle */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Power className="w-3.5 h-3.5 text-brand-600" />
                  Trạng thái mở bán trên Bot
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">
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
                    : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {status === 'ACTIVE' ? 'Đang bán' : 'Tạm ẩn'}
              </button>
            </div>

            {/* Dirty warning notice if user changed values */}
            {isDirty && (
              <div className="p-2.5 rounded-xl bg-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
                <span>Bạn có thay đổi chưa lưu.</span>
                <button
                  type="button"
                  onClick={() => {
                    setPriceInput(
                      initialState.price > 0 ? formatThousandSeparated(initialState.price) : ''
                    );
                    setCustomTitle(initialState.title);
                    setDescription(initialState.description);
                    setStatus(initialState.status);
                    setError(null);
                    setTitleError(null);
                    setSubmitError(null);
                  }}
                  className="text-brand-700 hover:underline inline-flex items-center gap-1 font-medium"
                >
                  <RotateCcw className="w-3 h-3" />
                  Khôi phục
                </button>
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={handleRequestClose}
                disabled={isSaving}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={isSaving || (status === 'ACTIVE' && (!isValidNumber || currentNumericPrice <= 0))}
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
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xl max-w-sm w-full space-y-3 animate-dialog-modal">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Hủy bỏ thay đổi chưa lưu?
                  </h4>
                  <p className="text-xs text-slate-500 mt-1">
                    Các thông tin giá bán và mô tả bạn vừa chỉnh sửa sẽ bị hủy và không được lưu. Bạn có chắc muốn đóng?
                  </p>
                </div>
                <div className="pt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDiscardConfirm(false)}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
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
