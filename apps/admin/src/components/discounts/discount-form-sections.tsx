'use client';

import React from 'react';
import { Calendar, FolderTree, Globe, Layers, Lock, Package, Search, Tag, Users } from 'lucide-react';
import type { CatalogCategoryDto, CatalogProductDto } from '@sumistore/contracts';
import { SettingSwitch } from '@/components/SettingSwitch';
import { formatVnd } from '@/lib/checkout-client';

export function DiscountRulesSection({
  code,
  setCode,
  discountType,
  setDiscountType,
  discountValue,
  setDiscountValue,
  maxDiscountVnd,
  setMaxDiscountVnd,
  errors,
  isRulesLocked,
}: {
  code: string;
  setCode: (v: string) => void;
  discountType: 'PERCENT' | 'FIXED_VND';
  setDiscountType: (v: 'PERCENT' | 'FIXED_VND') => void;
  discountValue: number;
  setDiscountValue: (v: number) => void;
  maxDiscountVnd: string;
  setMaxDiscountVnd: (v: string) => void;
  errors: Record<string, string>;
  isRulesLocked: boolean;
}) {
  return (
    <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3.5">
      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
        <Tag className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        Thông tin mã & Mức giảm
      </h4>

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
          aria-invalid={!!errors.code}
          className={`form-field w-full px-3 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${
            errors.code ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
          } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
        />
        {errors.code && <p className="text-[11px] text-rose-600">{errors.code}</p>}
        <p className="text-[11px] text-slate-400">
          Từ 3 đến 32 ký tự, viết hoa không dấu (A-Z, 0-9, _, -)
        </p>
      </div>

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
              className={`control px-3 text-xs font-medium border text-center transition justify-center ${
                discountType === 'PERCENT'
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold'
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
              className={`control px-3 text-xs font-medium border text-center transition justify-center ${
                discountType === 'FIXED_VND'
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold'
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
            aria-invalid={!!errors.discountValue}
            className={`form-field w-full px-3 text-xs bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-slate-100 transition-colors ${
              errors.discountValue ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
            } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
          />
          {errors.discountValue && (
            <p className="text-[11px] text-rose-600">{errors.discountValue}</p>
          )}
        </div>
      </div>

      {discountType === 'PERCENT' && (
        <div className="space-y-1 pt-1">
          <label
            htmlFor="max-discount-vnd"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Giảm tối đa (VNĐ) <span className="text-slate-400 font-normal">(tùy chọn)</span>
          </label>
          <input
            id="max-discount-vnd"
            type="number"
            disabled={isRulesLocked}
            value={maxDiscountVnd}
            onChange={(e) => setMaxDiscountVnd(e.target.value)}
            placeholder="Không giới hạn mức trần"
            aria-invalid={!!errors.maxDiscountVnd}
            className={`form-field w-full px-3 text-xs bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${
              errors.maxDiscountVnd ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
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
  );
}

export function DiscountScheduleSection({
  startsAt,
  setStartsAt,
  expiresAt,
  setExpiresAt,
  visibility,
  setVisibility,
  isActive,
  setIsActive,
  errors,
  isRulesLocked,
}: {
  startsAt: string;
  setStartsAt: (v: string) => void;
  expiresAt: string;
  setExpiresAt: (v: string) => void;
  visibility: 'PRIVATE' | 'PUBLIC';
  setVisibility: (v: 'PRIVATE' | 'PUBLIC') => void;
  isActive: boolean;
  setIsActive: React.Dispatch<React.SetStateAction<boolean>>;
  errors: Record<string, string>;
  isRulesLocked: boolean;
}) {
  return (
    <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3.5">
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
            aria-invalid={!!errors.startsAt}
            className={`form-field w-full px-3 text-xs bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-slate-100 transition-colors ${
              errors.startsAt ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
            } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
          />
          {errors.startsAt && <p className="text-[11px] text-rose-600">{errors.startsAt}</p>}
        </div>

        <div className="space-y-1">
          <label
            htmlFor="expires-at"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Thời gian kết thúc <span className="text-slate-400 font-normal">(tùy chọn)</span>
          </label>
          <input
            id="expires-at"
            type="datetime-local"
            disabled={isRulesLocked}
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            aria-invalid={!!errors.expiresAt}
            className={`form-field w-full px-3 text-xs bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-slate-100 transition-colors ${
              errors.expiresAt ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
            } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
          />
          {errors.expiresAt && <p className="text-[11px] text-rose-600">{errors.expiresAt}</p>}
          <p className="text-[11px] text-slate-400">Để trống nếu mã có hiệu lực dài hạn</p>
        </div>
      </div>

      <div className="space-y-1.5 pt-1">
        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          Chế độ hiển thị
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label
            className={`flex items-start gap-2.5 p-3 rounded-none border cursor-pointer transition ${
              visibility === 'PRIVATE'
                ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/40'
                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
            }`}
          >
            <input
              type="radio"
              name="visibility"
              value="PRIVATE"
              checked={visibility === 'PRIVATE'}
              onChange={() => setVisibility('PRIVATE')}
              className="form-choice mt-0.5"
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
            className={`flex items-start gap-2.5 p-3 rounded-none border cursor-pointer transition ${
              visibility === 'PUBLIC'
                ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/40'
                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
            }`}
          >
            <input
              type="radio"
              name="visibility"
              value="PUBLIC"
              checked={visibility === 'PUBLIC'}
              onChange={() => setVisibility('PUBLIC')}
              className="form-choice mt-0.5"
            />
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-xs text-indigo-800 dark:text-indigo-300">
                <Globe className="w-3.5 h-3.5 text-indigo-600" />
                <span>Công khai</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Xuất hiện trong danh sách “Ưu đãi hiện có” tại trang thanh toán của khách.
              </p>
            </div>
          </label>
        </div>
      </div>

      <div className="flex items-center justify-between p-3 rounded-none border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30">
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
        <SettingSwitch
          checked={isActive}
          onChange={() => setIsActive((current) => !current)}
          label="Bật tắt mã giảm giá"
          disabled={isRulesLocked}
        />
      </div>
    </div>
  );
}

export function DiscountScopeSection({
  scope,
  setScope,
  scopeIds,
  setScopeIds,
  toggleScopeId,
  catalogSearch,
  setCatalogSearch,
  catalogPage,
  setCatalogPage,
  productsList,
  categoriesList,
  totalProducts,
  catalogPageSize,
  isLoadingCatalog,
  catalogError,
  errors,
  isRulesLocked,
}: {
  scope: 'ALL' | 'PRODUCTS' | 'CATEGORIES';
  setScope: (v: 'ALL' | 'PRODUCTS' | 'CATEGORIES') => void;
  scopeIds: string[];
  setScopeIds: (v: string[]) => void;
  toggleScopeId: (id: string) => void;
  catalogSearch: string;
  setCatalogSearch: (v: string) => void;
  catalogPage: number;
  setCatalogPage: React.Dispatch<React.SetStateAction<number>>;
  productsList: CatalogProductDto[];
  categoriesList: CatalogCategoryDto[];
  totalProducts: number;
  catalogPageSize: number;
  isLoadingCatalog: boolean;
  catalogError: string | null;
  errors: Record<string, string>;
  isRulesLocked: boolean;
}) {
  return (
    <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3.5">
      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
        <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        Phạm vi áp dụng
      </h4>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { key: 'ALL', label: 'Toàn bộ shop', icon: Layers },
            { key: 'PRODUCTS', label: 'Theo sản phẩm', icon: Package },
            { key: 'CATEGORIES', label: 'Theo danh mục', icon: FolderTree },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            disabled={isRulesLocked}
            onClick={() => {
              setScope(key);
              if (key === 'ALL') setScopeIds([]);
            }}
            className={`py-2 px-2.5 text-xs font-medium rounded-none border text-center transition flex flex-col items-center gap-1 ${
              scope === key
                ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
            } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {scope !== 'ALL' && (
        <div className="p-3.5 rounded-none border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {scope === 'PRODUCTS' ? 'Chọn sản phẩm' : 'Chọn danh mục'} ({scopeIds.length} đã chọn)
            </span>
            {scopeIds.length > 0 && !isRulesLocked && (
              <button
                type="button"
                onClick={() => setScopeIds([])}
                className="control-text text-[11px] text-rose-500 hover:underline justify-center"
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
              className="form-field w-full pl-8 pr-3 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>

          {isLoadingCatalog ? (
            <p className="text-xs text-slate-400 py-3 text-center">Đang tải danh mục...</p>
          ) : catalogError ? (
            <p className="text-xs text-rose-600 py-3 text-center">{catalogError}</p>
          ) : (
            <div className="max-h-44 overflow-y-auto space-y-1 divide-y divide-slate-100 dark:divide-slate-800/60">
              {scope === 'PRODUCTS' ? (
                productsList.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2 text-center">
                    Không tìm thấy sản phẩm nào
                  </p>
                ) : (
                  productsList.map((p) => {
                    const checked = scopeIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`flex items-center justify-between py-1.5 px-2 rounded-none cursor-pointer text-xs ${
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
                            className="form-choice"
                          />
                          <span className="truncate font-medium">{p.title}</span>
                        </div>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {p.salePriceVnd == null ? 'Chưa định giá' : formatVnd(p.salePriceVnd)}
                        </span>
                      </label>
                    );
                  })
                )
              ) : categoriesList.length === 0 ? (
                <p className="text-xs text-slate-400 py-2 text-center">
                  Không tìm thấy danh mục nào
                </p>
              ) : (
                categoriesList.map((c) => {
                  const checked = scopeIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-center justify-between py-1.5 px-2 rounded-none cursor-pointer text-xs ${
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
                          className="form-choice"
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

          {scope === 'PRODUCTS' && totalProducts > catalogPageSize && (
            <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
              <span>
                Trang {catalogPage} / {Math.ceil(totalProducts / catalogPageSize)}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={catalogPage <= 1 || isLoadingCatalog}
                  onClick={() => setCatalogPage((current) => Math.max(1, current - 1))}
                  className="control-compact border border-slate-200 px-2 hover:bg-white disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800 justify-center"
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={
                    catalogPage >= Math.ceil(totalProducts / catalogPageSize) || isLoadingCatalog
                  }
                  onClick={() => setCatalogPage((current) => current + 1)}
                  className="control-compact border border-slate-200 px-2 hover:bg-white disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800 justify-center"
                >
                  Sau
                </button>
              </div>
            </div>
          )}

          {errors.scopeIds && <p className="text-[11px] text-rose-600 pt-0.5">{errors.scopeIds}</p>}
        </div>
      )}
    </div>
  );
}

export function DiscountLimitsSection({
  minOrderVnd,
  setMinOrderVnd,
  totalUsageLimit,
  setTotalUsageLimit,
  perCustomerLimit,
  setPerCustomerLimit,
  errors,
  isRulesLocked,
}: {
  minOrderVnd: number;
  setMinOrderVnd: (v: number) => void;
  totalUsageLimit: string;
  setTotalUsageLimit: (v: string) => void;
  perCustomerLimit: string;
  setPerCustomerLimit: (v: string) => void;
  errors: Record<string, string>;
  isRulesLocked: boolean;
}) {
  return (
    <div className="space-y-3.5">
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
          aria-invalid={!!errors.minOrderVnd}
          className={`form-field w-full px-3 text-xs bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-slate-100 transition-colors ${
            errors.minOrderVnd ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
          } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
        />
        {errors.minOrderVnd && <p className="text-[11px] text-rose-600">{errors.minOrderVnd}</p>}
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
            aria-invalid={!!errors.totalUsageLimit}
            className={`form-field w-full px-3 text-xs bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${
              errors.totalUsageLimit ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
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
            aria-invalid={!!errors.perCustomerLimit}
            className={`form-field w-full px-3 text-xs bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${
              errors.perCustomerLimit ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
            } ${isRulesLocked ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : ''}`}
          />
          {errors.perCustomerLimit && (
            <p className="text-[11px] text-rose-600">{errors.perCustomerLimit}</p>
          )}
        </div>
      </div>
    </div>
  );
}
