'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  AlertTriangle,
  Info,
  Calendar,
  Layers,
  Lock,
  Globe,
  Tag,
  Package,
  FolderTree,
  AlertCircle,
  Search,
  Check,
  Copy,
  Users,
} from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { useScrollLock } from '@/lib/scroll-lock';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import type {
  AdminDiscountCode,
  DiscountCodeInput,
  CatalogProductDto,
} from '@sumistore/contracts';
import type { CatalogCategory } from '@/lib/admin-data-provider';
import { formatVnd } from '@/lib/checkout-client';

interface DiscountFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: AdminDiscountCode | null;
  onSuccess: () => void;
}

function toLocalDatetimeString(isoString?: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset();
  const localDate = new Date(d.getTime() - offset * 60000);
  return localDate.toISOString().slice(0, 16);
}

function fromLocalDatetimeString(localString: string): string | null {
  if (!localString.trim()) return null;
  const d = new Date(localString);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function DiscountFormDrawer({
  isOpen,
  onClose,
  initialData,
  onSuccess,
}: DiscountFormDrawerProps) {
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();
  const copy = useAdminClipboard();

  const [copiedId, setCopiedId] = useState(false);

  useScrollLock(isOpen);

  const isEditing = Boolean(initialData);
  const isRulesLocked = useMemo(() => {
    if (!initialData) return false;
    return initialData.usage.reserved > 0 || initialData.usage.redeemed > 0;
  }, [initialData]);

  // Form Fields
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FIXED_VND'>('PERCENT');
  const [discountValue, setDiscountValue] = useState<number>(10);
  const [maxDiscountVnd, setMaxDiscountVnd] = useState<string>('');
  const [minOrderVnd, setMinOrderVnd] = useState<number>(0);
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PRIVATE');
  const [scope, setScope] = useState<'ALL' | 'PRODUCTS' | 'CATEGORIES'>('ALL');
  const [scopeIds, setScopeIds] = useState<string[]>([]);
  const [totalUsageLimit, setTotalUsageLimit] = useState<string>('');
  const [perCustomerLimit, setPerCustomerLimit] = useState<string>('');

  // Catalog Options
  const [productsList, setProductsList] = useState<CatalogProductDto[]>([]);
  const [categoriesList, setCategoriesList] = useState<CatalogCategory[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);

  // Status
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  // Keyboard escape
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Initialize or reset form
  useEffect(() => {
    if (initialData) {
      setCode(initialData.code);
      setDiscountType(initialData.discountType);
      setDiscountValue(initialData.discountValue);
      setMaxDiscountVnd(
        initialData.maxDiscountVnd !== null && initialData.maxDiscountVnd !== undefined
          ? String(initialData.maxDiscountVnd)
          : '',
      );
      setMinOrderVnd(initialData.minOrderVnd || 0);
      setStartsAt(toLocalDatetimeString(initialData.startsAt));
      setExpiresAt(toLocalDatetimeString(initialData.expiresAt));
      setIsActive(initialData.isActive);
      setVisibility(initialData.visibility);
      setScope(initialData.scope);
      setScopeIds(initialData.scopeIds || []);
      setTotalUsageLimit(
        initialData.totalUsageLimit !== null && initialData.totalUsageLimit !== undefined
          ? String(initialData.totalUsageLimit)
          : '',
      );
      setPerCustomerLimit(
        initialData.perCustomerLimit !== null && initialData.perCustomerLimit !== undefined
          ? String(initialData.perCustomerLimit)
          : '',
      );
    } else {
      setCode('');
      setDiscountType('PERCENT');
      setDiscountValue(10);
      setMaxDiscountVnd('');
      setMinOrderVnd(0);
      const now = new Date();
      setStartsAt(toLocalDatetimeString(now.toISOString()));
      setExpiresAt('');
      setIsActive(true);
      setVisibility('PRIVATE');
      setScope('ALL');
      setScopeIds([]);
      setTotalUsageLimit('');
      setPerCustomerLimit('');
    }
    setErrors({});
    setConflictError(null);
  }, [initialData, isOpen]);

  // Load catalog items when scope changes
  useEffect(() => {
    if (!isOpen) return;

    if (scope === 'PRODUCTS' && productsList.length === 0) {
      setIsLoadingCatalog(true);
      dataProvider
        .getCatalogProducts({ limit: 100 })
        .then((res) => setProductsList(res.items))
        .catch(() => {})
        .finally(() => setIsLoadingCatalog(false));
    } else if (scope === 'CATEGORIES' && categoriesList.length === 0) {
      setIsLoadingCatalog(true);
      dataProvider
        .getCatalogCategories()
        .then((res) => setCategoriesList(res))
        .catch(() => {})
        .finally(() => setIsLoadingCatalog(false));
    }
  }, [scope, isOpen, dataProvider, productsList.length, categoriesList.length]);

  const handleCopyId = async () => {
    if (initialData?.id) {
      if (await copy(initialData.id)) {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 2000);
      }
    }
  };

  // Client-side validation
  const validateForm = (): boolean => {
    const errs: Record<string, string> = {};

    if (isRulesLocked) {
      setErrors({});
      return true;
    }

    const trimmedCode = code.trim().toUpperCase();
    if (!trimmedCode) {
      errs.code = 'Vui lòng nhập mã giảm giá.';
    } else if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(trimmedCode)) {
      errs.code =
        'Mã phải từ 3 đến 32 ký tự, bắt đầu bằng chữ cái hoặc số, chỉ gồm ký tự ASCII (A-Z, 0-9, _, -).';
    }

    if (discountType === 'PERCENT') {
      if (!Number.isInteger(discountValue) || discountValue <= 0 || discountValue > 100) {
        errs.discountValue = 'Tỷ lệ giảm phần trăm phải là số nguyên từ 1 đến 100%.';
      }
      if (maxDiscountVnd.trim()) {
        const maxVal = Number(maxDiscountVnd);
        if (!Number.isInteger(maxVal) || maxVal <= 0) {
          errs.maxDiscountVnd = 'Số tiền giảm tối đa phải là số nguyên dương lớn hơn 0.';
        }
      }
    } else {
      if (!Number.isInteger(discountValue) || discountValue <= 0) {
        errs.discountValue = 'Số tiền giảm cố định phải là số nguyên dương lớn hơn 0 VNĐ.';
      }
    }

    if (!Number.isInteger(minOrderVnd) || minOrderVnd < 0) {
      errs.minOrderVnd = 'Giá trị đơn tối thiểu không được âm.';
    }

    if (!startsAt) {
      errs.startsAt = 'Vui lòng chọn thời điểm bắt đầu hiệu lực.';
    }

    if (startsAt && expiresAt) {
      const s = Date.parse(fromLocalDatetimeString(startsAt) || '');
      const e = Date.parse(fromLocalDatetimeString(expiresAt) || '');
      if (e <= s) {
        errs.expiresAt = 'Thời điểm kết thúc phải diễn ra sau thời điểm bắt đầu.';
      }
    }

    if (scope === 'PRODUCTS' && scopeIds.length === 0) {
      errs.scopeIds = 'Vui lòng chọn ít nhất một sản phẩm được áp dụng.';
    } else if (scope === 'CATEGORIES' && scopeIds.length === 0) {
      errs.scopeIds = 'Vui lòng chọn ít nhất một danh mục được áp dụng.';
    }

    if (totalUsageLimit.trim()) {
      const l = Number(totalUsageLimit);
      if (!Number.isInteger(l) || l <= 0) {
        errs.totalUsageLimit = 'Tổng lượt sử dụng phải là số nguyên dương.';
      }
    }

    if (perCustomerLimit.trim()) {
      const p = Number(perCustomerLimit);
      if (!Number.isInteger(p) || p <= 0) {
        errs.perCustomerLimit = 'Lượt dùng mỗi khách hàng phải là số nguyên dương.';
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm() || isSubmitting) return;

    setIsSubmitting(true);
    setConflictError(null);

    try {
      if (isEditing && initialData) {
        if (isRulesLocked) {
          // Locked rules: only PATCH status & visibility
          await dataProvider.patchDiscountCode(initialData.id, {
            revision: initialData.revision,
            isActive,
            visibility,
          });
          notifications.info('Thành công', 'Đã cập nhật trạng thái mã giảm giá thành công.');
        } else {
          // Full update via PUT
          const isoStarts = fromLocalDatetimeString(startsAt)!;
          const isoExpires = expiresAt ? fromLocalDatetimeString(expiresAt) : null;
          const payload: DiscountCodeInput = {
            code: code.trim().toUpperCase(),
            discountType,
            discountValue: Number(discountValue),
            maxDiscountVnd:
              discountType === 'PERCENT' && maxDiscountVnd.trim()
                ? Number(maxDiscountVnd)
                : null,
            minOrderVnd: Number(minOrderVnd) || 0,
            startsAt: isoStarts,
            expiresAt: isoExpires,
            isActive,
            visibility,
            scope,
            scopeIds: scope === 'ALL' ? [] : scopeIds,
            totalUsageLimit: totalUsageLimit.trim() ? Number(totalUsageLimit) : null,
            perCustomerLimit: perCustomerLimit.trim() ? Number(perCustomerLimit) : null,
          };

          await dataProvider.updateDiscountCode(initialData.id, {
            revision: initialData.revision,
            rules: payload,
          });
          notifications.info('Thành công', `Đã cập nhật mã giảm giá ${payload.code} thành công.`);
        }
      } else {
        // Create new
        const isoStarts = fromLocalDatetimeString(startsAt)!;
        const isoExpires = expiresAt ? fromLocalDatetimeString(expiresAt) : null;
        const payload: DiscountCodeInput = {
          code: code.trim().toUpperCase(),
          discountType,
          discountValue: Number(discountValue),
          maxDiscountVnd:
            discountType === 'PERCENT' && maxDiscountVnd.trim() ? Number(maxDiscountVnd) : null,
          minOrderVnd: Number(minOrderVnd) || 0,
          startsAt: isoStarts,
          expiresAt: isoExpires,
          isActive,
          visibility,
          scope,
          scopeIds: scope === 'ALL' ? [] : scopeIds,
          totalUsageLimit: totalUsageLimit.trim() ? Number(totalUsageLimit) : null,
          perCustomerLimit: perCustomerLimit.trim() ? Number(perCustomerLimit) : null,
        };

        await dataProvider.createDiscountCode(payload);
        notifications.info('Thành công', `Đã tạo mã giảm giá ${payload.code} thành công.`);
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      if (err?.code === 'DISCOUNT_CONFLICT' || err?.statusCode === 409) {
        setConflictError(
          'Xung đột phiên bản dữ liệu: Mã này vừa được chỉnh sửa bởi quản trị viên khác. Vui lòng làm mới danh sách.',
        );
      } else if (err?.code === 'DISCOUNT_RULES_LOCKED') {
        setConflictError(
          'Quy tắc đã khóa: Mã đã phát sinh lượt thanh toán hoặc giữ chỗ. Chỉ có thể bật/tắt hoặc đổi chế độ hiển thị.',
        );
      } else if (err?.code === 'DISCOUNT_DUPLICATE_CODE') {
        setErrors((prev) => ({
          ...prev,
          code: 'Mã giảm giá này đã tồn tại trong hệ thống. Vui lòng chọn mã khác.',
        }));
      } else {
        notifications.error(err);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleScopeId = (id: string) => {
    setScopeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const filteredProducts = useMemo(() => {
    if (!catalogSearch.trim()) return productsList;
    const term = catalogSearch.toLowerCase();
    return productsList.filter(
      (p) => p.title.toLowerCase().includes(term) || p.id.toLowerCase().includes(term),
    );
  }, [productsList, catalogSearch]);

  const filteredCategories = useMemo(() => {
    if (!catalogSearch.trim()) return categoriesList;
    const term = catalogSearch.toLowerCase();
    return categoriesList.filter((c) => c.name.toLowerCase().includes(term));
  }, [categoriesList, catalogSearch]);

  if (!isOpen) return null;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={initialData ? 'Chỉnh sửa mã giảm giá' : 'Tạo mã giảm giá mới'}
      >
        {/* Backdrop */}
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-xl max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 shadow-2xl dark:shadow-[-20px_0_50px_rgba(0,0,0,0.85)] flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 dark:ring-1 dark:ring-white/10 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {initialData ? `Chỉnh sửa mã: ${initialData.code}` : 'Tạo mã giảm giá mới'}
                    </h3>
                    <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-[11px] font-medium text-brand-800 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 border border-brand-200 dark:border-brand-800 px-2 py-0.5 rounded-full">
                      {initialData ? `Phiên bản v${initialData.revision}` : 'Mã mới'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {initialData ? (
                      <>
                        <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[220px]">
                          {initialData.id}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyId}
                          title="Sao chép ID mã giảm giá"
                          className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {copiedId && (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                            Đã chép!
                          </span>
                        )}
                      </>
                    ) : (
                      <span>Thiết lập mã khuyến mãi và chính sách chiết khấu đơn hàng</span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng bảng chỉnh sửa"
                  data-dialog-initial-focus
                  className="p-1.5 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all hover:scale-105 active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <form
              id="discount-drawer-form"
              onSubmit={handleSubmit}
              className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50 dark:bg-slate-950/20"
            >
              {/* Conflict Error Notice */}
              {conflictError && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex gap-2.5 items-start dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-200 shadow-xs">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <p className="font-bold">Xung đột phiên bản dữ liệu</p>
                    <p className="leading-relaxed">{conflictError}</p>
                  </div>
                </div>
              )}

              {/* Locked Rules Notice */}
              {isRulesLocked && (
                <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 text-sky-800 text-xs flex gap-2.5 items-start dark:bg-sky-950/60 dark:border-sky-800 dark:text-sky-200 shadow-xs">
                  <Lock className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <p className="font-bold">Quy tắc đã khóa bảo vệ lịch sử</p>
                    <p className="leading-relaxed">
                      Mã này đã có <strong>{initialData?.usage.reserved}</strong> lượt đặt trước và{' '}
                      <strong>{initialData?.usage.redeemed}</strong> lượt thanh toán. Để bảo vệ tính
                      nhất quán của đơn hàng, chỉ có thể bật/tắt kích hoạt và chuyển đổi chế độ hiển thị.
                    </p>
                  </div>
                </div>
              )}

              {/* CARD 1: THÔNG TIN MÃ & MỨC GIẢM */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Tag className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Thông tin mã & Mức giảm
                </h4>

                {/* Mã giảm giá */}
                <div className="space-y-1">
                  <label
                    htmlFor="discount-code"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Mã giảm giá <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="discount-code"
                    type="text"
                    disabled={isRulesLocked}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="VD: PHOSTORE10, TET2026, VIPDISCOUNT"
                    className={`w-full px-3 py-2 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white focus:border-brand-500 focus:outline-none transition-colors ${
                      errors.code
                        ? 'border-rose-400 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700'
                    } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
                  />
                  {errors.code && <p className="text-[11px] text-rose-600">{errors.code}</p>}
                  <p className="text-[11px] text-slate-400">
                    Từ 3 đến 32 ký tự, viết hoa không dấu (A-Z, 0-9, _, -)
                  </p>
                </div>

                {/* Hình thức giảm & Mức giảm */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Hình thức giảm <span className="text-rose-500">*</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isRulesLocked}
                        onClick={() => setDiscountType('PERCENT')}
                        className={`py-1.5 px-3 text-xs font-medium rounded-xl border text-center transition ${
                          discountType === 'PERCENT'
                            ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold shadow-2xs'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                        } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                      >
                        Phần trăm (%)
                      </button>
                      <button
                        type="button"
                        disabled={isRulesLocked}
                        onClick={() => {
                          setDiscountType('FIXED_VND');
                          setMaxDiscountVnd('');
                        }}
                        className={`py-1.5 px-3 text-xs font-medium rounded-xl border text-center transition ${
                          discountType === 'FIXED_VND'
                            ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold shadow-2xs'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                        } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                      >
                        Số tiền (VNĐ)
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="discount-value"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {discountType === 'PERCENT' ? 'Tỷ lệ giảm (%)' : 'Số tiền giảm (VNĐ)'}{' '}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="discount-value"
                      type="number"
                      disabled={isRulesLocked}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(Number(e.target.value))}
                      min={1}
                      max={discountType === 'PERCENT' ? 100 : undefined}
                      className={`w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-slate-100 focus:bg-white focus:border-brand-500 focus:outline-none transition-colors ${
                        errors.discountValue
                          ? 'border-rose-400'
                          : 'border-slate-200 dark:border-slate-700'
                      } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
                    />
                    {errors.discountValue && (
                      <p className="text-[11px] text-rose-600">{errors.discountValue}</p>
                    )}
                  </div>
                </div>

                {/* Giảm tối đa (nếu % ) */}
                {discountType === 'PERCENT' && (
                  <div className="space-y-1 pt-1">
                    <label
                      htmlFor="max-discount-vnd"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Giảm tối đa (VNĐ){' '}
                      <span className="text-slate-400 font-normal">(tùy chọn)</span>
                    </label>
                    <input
                      id="max-discount-vnd"
                      type="number"
                      disabled={isRulesLocked}
                      value={maxDiscountVnd}
                      onChange={(e) => setMaxDiscountVnd(e.target.value)}
                      placeholder="Không giới hạn mức trần"
                      className={`w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white focus:border-brand-500 focus:outline-none transition-colors ${
                        errors.maxDiscountVnd
                          ? 'border-rose-400'
                          : 'border-slate-200 dark:border-slate-700'
                      } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
                    />
                    {errors.maxDiscountVnd && (
                      <p className="text-[11px] text-rose-600">{errors.maxDiscountVnd}</p>
                    )}
                    <p className="text-[11px] text-slate-400">
                      Khống chế số tiền chiết khấu tối đa khi giảm theo tỷ lệ phần trăm
                    </p>
                  </div>
                )}
              </div>

              {/* CARD 2: THỜI HẠN & HIỂN THỊ */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Thời gian hiệu lực & Hiển thị
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="starts-at"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Thời gian bắt đầu <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="starts-at"
                      type="datetime-local"
                      disabled={isRulesLocked}
                      value={startsAt}
                      onChange={(e) => setStartsAt(e.target.value)}
                      className={`w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-slate-100 focus:bg-white focus:border-brand-500 focus:outline-none transition-colors ${
                        errors.startsAt
                          ? 'border-rose-400'
                          : 'border-slate-200 dark:border-slate-700'
                      } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
                    />
                    {errors.startsAt && (
                      <p className="text-[11px] text-rose-600">{errors.startsAt}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="expires-at"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Thời gian kết thúc{' '}
                      <span className="text-slate-400 font-normal">(tùy chọn)</span>
                    </label>
                    <input
                      id="expires-at"
                      type="datetime-local"
                      disabled={isRulesLocked}
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      className={`w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-slate-100 focus:bg-white focus:border-brand-500 focus:outline-none transition-colors ${
                        errors.expiresAt
                          ? 'border-rose-400'
                          : 'border-slate-200 dark:border-slate-700'
                      } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
                    />
                    {errors.expiresAt && (
                      <p className="text-[11px] text-rose-600">{errors.expiresAt}</p>
                    )}
                    <p className="text-[11px] text-slate-400">Để trống nếu mã có hiệu lực dài hạn</p>
                  </div>
                </div>

                {/* Chế độ hiển thị */}
                <div className="space-y-1.5 pt-1">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Chế độ hiển thị
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                        visibility === 'PRIVATE'
                          ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/40 shadow-2xs'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="PRIVATE"
                        checked={visibility === 'PRIVATE'}
                        onChange={() => setVisibility('PRIVATE')}
                        className="mt-0.5 text-brand-600 focus:ring-brand-500"
                      />
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800 dark:text-slate-200">
                          <Lock className="w-3.5 h-3.5 text-slate-500" />
                          <span>Riêng tư (Mặc định)</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          Không hiện công khai. Chỉ khách hàng được gửi mã mới có thể áp dụng.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                        visibility === 'PUBLIC'
                          ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/40 shadow-2xs'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="PUBLIC"
                        checked={visibility === 'PUBLIC'}
                        onChange={() => setVisibility('PUBLIC')}
                        className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-indigo-800 dark:text-indigo-300">
                          <Globe className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Công khai (Public)</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          Xuất hiện trong danh sách “Ưu đãi hiện có” tại trang checkout của khách.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Trạng thái kích hoạt toggle */}
                <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30">
                  <div>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                      Kích hoạt sử dụng
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isActive
                        ? 'Mã đang bật và sẵn sàng nhận lượt áp dụng'
                        : 'Mã đang tạm tắt. Khách hàng không thể áp dụng mã này'}
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>
              </div>

              {/* CARD 3: PHẠM VI ÁP DỤNG */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Phạm vi áp dụng
                </h4>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={isRulesLocked}
                    onClick={() => {
                      setScope('ALL');
                      setScopeIds([]);
                    }}
                    className={`py-2 px-2.5 text-xs font-medium rounded-xl border text-center transition flex flex-col items-center gap-1 ${
                      scope === 'ALL'
                        ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold shadow-2xs'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                    } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <Layers className="w-4 h-4" />
                    <span>Toàn bộ shop</span>
                  </button>
                  <button
                    type="button"
                    disabled={isRulesLocked}
                    onClick={() => setScope('PRODUCTS')}
                    className={`py-2 px-2.5 text-xs font-medium rounded-xl border text-center transition flex flex-col items-center gap-1 ${
                      scope === 'PRODUCTS'
                        ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold shadow-2xs'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                    } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <Package className="w-4 h-4" />
                    <span>Theo sản phẩm</span>
                  </button>
                  <button
                    type="button"
                    disabled={isRulesLocked}
                    onClick={() => setScope('CATEGORIES')}
                    className={`py-2 px-2.5 text-xs font-medium rounded-xl border text-center transition flex flex-col items-center gap-1 ${
                      scope === 'CATEGORIES'
                        ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold shadow-2xs'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                    } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <FolderTree className="w-4 h-4" />
                    <span>Theo danh mục</span>
                  </button>
                </div>

                {/* Scope Picker with Search */}
                {scope !== 'ALL' && (
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {scope === 'PRODUCTS' ? 'Chọn sản phẩm' : 'Chọn danh mục'} ({scopeIds.length}{' '}
                        đã chọn)
                      </span>
                      {scopeIds.length > 0 && !isRulesLocked && (
                        <button
                          type="button"
                          onClick={() => setScopeIds([])}
                          className="text-[11px] text-rose-500 hover:underline"
                        >
                          Bỏ chọn tất cả
                        </button>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder={
                          scope === 'PRODUCTS' ? 'Tìm kiếm tên sản phẩm...' : 'Tìm kiếm danh mục...'
                        }
                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-500"
                      />
                    </div>

                    {isLoadingCatalog ? (
                      <p className="text-xs text-slate-400 py-3 text-center">Đang tải danh mục...</p>
                    ) : (
                      <div className="max-h-44 overflow-y-auto space-y-1 divide-y divide-slate-100 dark:divide-slate-800/60">
                        {scope === 'PRODUCTS' ? (
                          filteredProducts.length === 0 ? (
                            <p className="text-xs text-slate-400 py-2 text-center">
                              Không tìm thấy sản phẩm nào
                            </p>
                          ) : (
                            filteredProducts.map((p) => {
                              const checked = scopeIds.includes(p.id);
                              return (
                                <label
                                  key={p.id}
                                  className={`flex items-center justify-between py-1.5 px-2 rounded-lg cursor-pointer text-xs ${
                                    checked
                                      ? 'bg-brand-50/60 dark:bg-brand-950/40 text-brand-900 dark:text-brand-200'
                                      : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                                  } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                                >
                                  <div className="flex items-center gap-2 min-w-0 pr-2">
                                    <input
                                      type="checkbox"
                                      disabled={isRulesLocked}
                                      checked={checked}
                                      onChange={() => toggleScopeId(p.id)}
                                      className="rounded text-brand-600 focus:ring-brand-500"
                                    />
                                    <span className="truncate font-medium">{p.title}</span>
                                  </div>
                                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                    {p.salePriceVnd == null
                                      ? 'Chưa định giá'
                                      : formatVnd(p.salePriceVnd)}
                                  </span>
                                </label>
                              );
                            })
                          )
                        ) : filteredCategories.length === 0 ? (
                          <p className="text-xs text-slate-400 py-2 text-center">
                            Không tìm thấy danh mục nào
                          </p>
                        ) : (
                          filteredCategories.map((c) => {
                            const checked = scopeIds.includes(c.id);
                            return (
                              <label
                                key={c.id}
                                className={`flex items-center justify-between py-1.5 px-2 rounded-lg cursor-pointer text-xs ${
                                  checked
                                    ? 'bg-brand-50/60 dark:bg-brand-950/40 text-brand-900 dark:text-brand-200'
                                    : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                                } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                              >
                                <div className="flex items-center gap-2 min-w-0 pr-2">
                                  <input
                                    type="checkbox"
                                    disabled={isRulesLocked}
                                    checked={checked}
                                    onChange={() => toggleScopeId(c.id)}
                                    className="rounded text-brand-600 focus:ring-brand-500"
                                  />
                                  <span className="truncate font-medium">{c.name}</span>
                                </div>
                                <span className="text-[11px] text-slate-400 shrink-0">
                                  {c.productCount} sản phẩm
                                </span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    )}

                    {errors.scopeIds && (
                      <p className="text-[11px] text-rose-600 pt-0.5">{errors.scopeIds}</p>
                    )}
                  </div>
                )}
              </div>

              {/* CARD 4: GIỚI HẠN SỬ DỤNG & ĐIỀU KIỆN ĐƠN */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Hạn ngạch & Đơn tối thiểu
                </h4>

                <div className="space-y-1">
                  <label
                    htmlFor="min-order-vnd"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Giá trị đơn hàng tối thiểu (VNĐ)
                  </label>
                  <input
                    id="min-order-vnd"
                    type="number"
                    disabled={isRulesLocked}
                    value={minOrderVnd}
                    onChange={(e) => setMinOrderVnd(Number(e.target.value))}
                    min={0}
                    className={`w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-slate-100 focus:bg-white focus:border-brand-500 focus:outline-none transition-colors ${
                      errors.minOrderVnd
                        ? 'border-rose-400'
                        : 'border-slate-200 dark:border-slate-700'
                    } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
                  />
                  {errors.minOrderVnd && (
                    <p className="text-[11px] text-rose-600">{errors.minOrderVnd}</p>
                  )}
                  <p className="text-[11px] text-slate-400">0 ₫ = không ràng buộc giá trị tối thiểu</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label
                      htmlFor="total-usage-limit"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Tổng lượt dùng toàn hệ thống
                    </label>
                    <input
                      id="total-usage-limit"
                      type="number"
                      disabled={isRulesLocked}
                      value={totalUsageLimit}
                      onChange={(e) => setTotalUsageLimit(e.target.value)}
                      placeholder="Không giới hạn"
                      min={1}
                      className={`w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white focus:border-brand-500 focus:outline-none transition-colors ${
                        errors.totalUsageLimit
                          ? 'border-rose-400'
                          : 'border-slate-200 dark:border-slate-700'
                      } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
                    />
                    {errors.totalUsageLimit && (
                      <p className="text-[11px] text-rose-600">{errors.totalUsageLimit}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="per-customer-limit"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Lượt dùng mỗi khách hàng
                    </label>
                    <input
                      id="per-customer-limit"
                      type="number"
                      disabled={isRulesLocked}
                      value={perCustomerLimit}
                      onChange={(e) => setPerCustomerLimit(e.target.value)}
                      placeholder="Không giới hạn"
                      min={1}
                      className={`w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white focus:border-brand-500 focus:outline-none transition-colors ${
                        errors.perCustomerLimit
                          ? 'border-rose-400'
                          : 'border-slate-200 dark:border-slate-700'
                      } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
                    />
                    {errors.perCustomerLimit && (
                      <p className="text-[11px] text-rose-600">{errors.perCustomerLimit}</p>
                    )}
                  </div>
                </div>
              </div>
            </form>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors"
              >
                Hủy
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  form="discount-drawer-form"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white shadow-xs transition-colors active:scale-95 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Đang lưu...' : isEditing ? 'Cập nhật mã' : 'Tạo mã mới'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
