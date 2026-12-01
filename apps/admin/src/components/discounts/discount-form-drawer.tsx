'use client';

import React, { useState, useEffect } from 'react';
import { X, Save, AlertTriangle, Lock, Copy } from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { useScrollLock } from '@/lib/scroll-lock';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import type { AdminDiscountCode } from '@sumistore/contracts';
import { StatusBadge } from '@/components/Badge';
import { useDiscountCatalogPicker } from '@/lib/use-discount-catalog-picker';
import { useDiscountForm } from '@/lib/use-discount-form';
import {
  DiscountLimitsSection,
  DiscountRulesSection,
  DiscountScheduleSection,
  DiscountScopeSection,
} from './discount-form-sections';

interface DiscountFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: AdminDiscountCode | null;
  onSuccess: () => void;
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

  const form = useDiscountForm({
    isOpen,
    initialData,
    dataProvider,
    notifications,
    onClose,
    onSuccess,
  });

  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogPage, setCatalogPage] = useState(1);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    setCatalogPage(1);
  }, [catalogSearch, form.scope]);

  const {
    products: productsList,
    categories: categoriesList,
    totalProducts,
    pageSize: catalogPageSize,
    isLoading: isLoadingCatalog,
    error: catalogError,
  } = useDiscountCatalogPicker({
    isOpen,
    scope: form.scope,
    search: catalogSearch,
    page: catalogPage,
    selectedIds: form.scope === 'PRODUCTS' ? form.scopeIds : [],
    dataProvider,
  });

  const handleCopyId = async () => {
    if (initialData?.id && (await copy(initialData.id))) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const toggleScopeId = (id: string) => {
    form.setScopeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  if (!isOpen) return null;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={initialData ? 'Chỉnh sửa mã giảm giá' : 'Tạo mã giảm giá mới'}
      >
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-xl max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 rounded-none relative overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-none mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {initialData ? `Chỉnh sửa mã: ${initialData.code}` : 'Tạo mã giảm giá mới'}
                    </h3>
                    <StatusBadge tone="brand">
                      {initialData ? `Lần sửa #${initialData.revision}` : 'Mã mới'}
                    </StatusBadge>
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
                          className="control-icon-compact text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors justify-center"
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
                  className="control-icon text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form
              id="discount-drawer-form"
              onSubmit={form.handleSubmit}
              className="flex-1 overflow-y-auto p-5 space-y-5 bg-white dark:bg-slate-900"
            >
              {form.conflictError && (
                <div className="p-3.5 rounded-none bg-rose-50/80 border-l-2 border-rose-500 text-rose-800 text-xs flex gap-2.5 items-start dark:bg-rose-950/60 dark:text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <p className="font-bold">Xung đột phiên bản dữ liệu</p>
                    <p className="leading-relaxed">{form.conflictError}</p>
                  </div>
                </div>
              )}

              {form.isRulesLocked && (
                <div className="p-3.5 rounded-none bg-sky-50/80 border-l-2 border-sky-500 text-sky-800 text-xs flex gap-2.5 items-start dark:bg-sky-950/60 dark:text-sky-200">
                  <Lock className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <p className="font-bold">Quy tắc đã khóa bảo vệ lịch sử</p>
                    <p className="leading-relaxed">
                      Mã này đã có <strong>{initialData?.usage.reserved}</strong> lượt đặt trước và{' '}
                      <strong>{initialData?.usage.redeemed}</strong> lượt thanh toán. Để bảo vệ tính
                      nhất quán của đơn hàng, chỉ có thể bật/tắt kích hoạt và chuyển đổi chế độ hiển
                      thị.
                    </p>
                  </div>
                </div>
              )}

              <DiscountRulesSection
                code={form.code}
                setCode={form.setCode}
                discountType={form.discountType}
                setDiscountType={form.setDiscountType}
                discountValue={form.discountValue}
                setDiscountValue={form.setDiscountValue}
                maxDiscountVnd={form.maxDiscountVnd}
                setMaxDiscountVnd={form.setMaxDiscountVnd}
                errors={form.errors}
                isRulesLocked={form.isRulesLocked}
              />

              <DiscountScheduleSection
                startsAt={form.startsAt}
                setStartsAt={form.setStartsAt}
                expiresAt={form.expiresAt}
                setExpiresAt={form.setExpiresAt}
                visibility={form.visibility}
                setVisibility={form.setVisibility}
                isActive={form.isActive}
                setIsActive={form.setIsActive}
                errors={form.errors}
                isRulesLocked={form.isRulesLocked}
              />

              <DiscountScopeSection
                scope={form.scope}
                setScope={form.setScope}
                scopeIds={form.scopeIds}
                setScopeIds={form.setScopeIds}
                toggleScopeId={toggleScopeId}
                catalogSearch={catalogSearch}
                setCatalogSearch={setCatalogSearch}
                catalogPage={catalogPage}
                setCatalogPage={setCatalogPage}
                productsList={productsList}
                categoriesList={categoriesList}
                totalProducts={totalProducts}
                catalogPageSize={catalogPageSize}
                isLoadingCatalog={isLoadingCatalog}
                catalogError={catalogError}
                errors={form.errors}
                isRulesLocked={form.isRulesLocked}
              />

              <DiscountLimitsSection
                minOrderVnd={form.minOrderVnd}
                setMinOrderVnd={form.setMinOrderVnd}
                totalUsageLimit={form.totalUsageLimit}
                setTotalUsageLimit={form.setTotalUsageLimit}
                perCustomerLimit={form.perCustomerLimit}
                setPerCustomerLimit={form.setPerCustomerLimit}
                errors={form.errors}
                isRulesLocked={form.isRulesLocked}
              />
            </form>

            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={form.isSubmitting}
                className="control px-4 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors justify-center"
              >
                Hủy
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  form="discount-drawer-form"
                  disabled={form.isSubmitting}
                  className="control inline-flex items-center gap-1.5 px-4 bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white transition-colors disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {form.isSubmitting
                      ? 'Đang lưu...'
                      : form.isEditing
                        ? 'Cập nhật mã'
                        : 'Tạo mã mới'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
