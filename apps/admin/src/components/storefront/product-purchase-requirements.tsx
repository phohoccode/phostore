'use client';

import React from 'react';
import { Mail, Shield, AlertCircle, Clock, Users } from 'lucide-react';

export interface PurchaseInputs {
  customerEmail?: string;
  slotMonths?: number;
  customerAccounts?: string[];
}

export interface PurchaseValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
}

export function validatePurchaseInputs(
  productType: string | null | undefined,
  purchaseRequirements: {
    customerEmail?: boolean;
    customerAccounts?: boolean;
    customerAccountEmailFormat?: boolean;
    slotMonths?: boolean;
    allowedMonths?: readonly number[];
    quantityFixed?: number;
  } | null | undefined,
  quantity: number,
  inputs: PurchaseInputs,
): PurchaseValidationResult {
  const errors: Record<string, string> = {};
  const normalizedType = (productType || '').toLowerCase().trim();

  // If product is explicitly unknown or unsupported
  if (normalizedType === 'unknown') {
    errors.general =
      'Sản phẩm này cần được nhân viên kiểm tra trước khi mua. Vui lòng nhắn cho bộ phận hỗ trợ để được hướng dẫn.';
    return { isValid: false, errors };
  }

  const needsEmail = Boolean(
    purchaseRequirements?.customerEmail ||
      normalizedType === 'slot' ||
      normalizedType === 'slot_chatgpt_business',
  );

  const needsSlotMonths = Boolean(
    purchaseRequirements?.slotMonths || normalizedType === 'slot_chatgpt_business',
  );

  const needsAccounts = Boolean(
    purchaseRequirements?.customerAccounts || normalizedType === 'upgrade_account',
  );
  const accountsAreEmails = Boolean(purchaseRequirements?.customerAccountEmailFormat);

  if (needsEmail) {
    const email = (inputs.customerEmail || '').trim();
    if (!email) {
      errors.customerEmail = 'Vui lòng nhập địa chỉ email nhận kích hoạt.';
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        errors.customerEmail = 'Địa chỉ email không đúng định dạng (ví dụ: name@example.com).';
      }
    }
  }

  if (needsSlotMonths) {
    const allowed =
      purchaseRequirements?.allowedMonths && purchaseRequirements.allowedMonths.length > 0
        ? purchaseRequirements.allowedMonths
        : [1, 3, 6, 12];
    const months = inputs.slotMonths;
    if (months === undefined || months === null || !allowed.includes(months)) {
      errors.slotMonths = `Vui lòng chọn thời hạn hợp lệ (${allowed.join(', ')} tháng).`;
    }
  }

  if (needsAccounts) {
    const accounts = inputs.customerAccounts || [];
    const accountsAreEmails = Boolean(purchaseRequirements?.customerAccountEmailFormat);
    if (accounts.length !== quantity) {
      errors.customerAccounts = accountsAreEmails
        ? `Vui lòng nhập đủ ${quantity} địa chỉ email nhận lời mời (hiện có ${accounts.length}).`
        : `Vui lòng nhập đủ ${quantity} tài khoản cần nâng cấp (hiện có ${accounts.length}).`;
    } else {
      const trimmedAccounts = accounts.map((acc) => (acc || '').trim());
      const hasEmpty = trimmedAccounts.some((acc) => acc.length === 0);
      if (hasEmpty) {
        errors.customerAccounts = accountsAreEmails
          ? 'Địa chỉ email không được để trống.'
          : 'Tài khoản không được để trống.';
      } else if (
        accountsAreEmails &&
        trimmedAccounts.some((acc) => acc.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(acc))
      ) {
        errors.customerAccounts =
          'Mỗi dòng phải là một địa chỉ email hợp lệ (ví dụ: name@example.com).';
      } else {
        const uniqueSet = new Set(trimmedAccounts.map((a) => a.toLowerCase()));
        if (uniqueSet.size !== trimmedAccounts.length) {
          errors.customerAccounts = accountsAreEmails
            ? 'Các địa chỉ email không được trùng lặp nhau.'
            : 'Các tài khoản không được trùng lặp nhau.';
        }
      }
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface ProductPurchaseRequirementsProps {
  productType?: string | null;
  purchaseRequirements?: {
    customerEmail?: boolean;
    customerAccounts?: boolean;
    customerAccountEmailFormat?: boolean;
    slotMonths?: boolean;
    allowedMonths?: readonly number[];
    quantityFixed?: number;
  } | null;
  quantity: number;
  inputs: PurchaseInputs;
  onChange: (next: PurchaseInputs) => void;
  errors?: Record<string, string>;
  className?: string;
  disabled?: boolean;
}

export function ProductPurchaseRequirements({
  productType,
  purchaseRequirements,
  quantity,
  inputs,
  onChange,
  errors = {},
  className = '',
  disabled = false,
}: ProductPurchaseRequirementsProps) {
  const normalizedType = (productType || '').toLowerCase().trim();

  const isUnknown = normalizedType === 'unknown';
  const needsEmail = Boolean(
    purchaseRequirements?.customerEmail ||
      normalizedType === 'slot' ||
      normalizedType === 'slot_chatgpt_business',
  );
  const needsSlotMonths = Boolean(
    purchaseRequirements?.slotMonths || normalizedType === 'slot_chatgpt_business',
  );
  const needsAccounts = Boolean(
    purchaseRequirements?.customerAccounts || normalizedType === 'upgrade_account',
  );
  const accountsAreEmails = Boolean(purchaseRequirements?.customerAccountEmailFormat);

  const allowedMonths =
    purchaseRequirements?.allowedMonths && purchaseRequirements.allowedMonths.length > 0
      ? purchaseRequirements.allowedMonths
      : [1, 3, 6, 12];

  // If this product requires no extra input and is supported
  if (!needsEmail && !needsSlotMonths && !needsAccounts && !isUnknown) {
    return null;
  }

  const handleEmailChange = (val: string) => {
    onChange({ ...inputs, customerEmail: val });
  };

  const handleMonthChange = (val: number) => {
    onChange({ ...inputs, slotMonths: val });
  };

  const handleAccountChange = (index: number, val: string) => {
    const current = [...(inputs.customerAccounts || [])];
    while (current.length < quantity) {
      current.push('');
    }
    current[index] = val;
    onChange({ ...inputs, customerAccounts: current.slice(0, quantity) });
  };

  return (
    <div className={`space-y-4 pt-3 pb-2 text-slate-800 font-sans ${className}`}>
      {/* Strict Flat UI: Section Header with hairline divider */}
      <div className="border-b border-slate-100 pb-2 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
          {needsAccounts ? (
            <Users className="w-3.5 h-3.5 text-brand-600" />
          ) : needsSlotMonths ? (
            <Clock className="w-3.5 h-3.5 text-brand-600" />
          ) : (
            <Mail className="w-3.5 h-3.5 text-brand-600" />
          )}
          Thông tin kích hoạt dịch vụ
        </span>
        <span className="text-[11px] text-slate-400 font-medium">Bắt buộc</span>
      </div>

      {/* Unknown / Unsupported warning */}
      {isUnknown && (
        <div className="p-3 rounded-none bg-amber-50/80 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Sản phẩm cần hỗ trợ đặt hàng</p>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              Sản phẩm này hiện chưa hỗ trợ mua tự động trên web. Bạn vui lòng liên hệ hỗ trợ để
              được tư vấn và kích hoạt trực tiếp.
            </p>
          </div>
        </div>
      )}

      {/* General Error Banner */}
      {errors.general && (
        <div className="p-2.5 rounded-none bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errors.general}</span>
        </div>
      )}

      {/* Customer Email Input */}
      {needsEmail && (
        <div className="space-y-1.5">
          <label
            htmlFor="customer-email-input"
            className="block text-xs font-semibold text-slate-700"
          >
            Email nhận lời mời / liên kết kích hoạt <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <input
              id="customer-email-input"
              type="email"
              disabled={disabled}
              value={inputs.customerEmail || ''}
              onChange={(e) => handleEmailChange(e.target.value)}
              placeholder="ví dụ: email_cua_ban@gmail.com"
              autoComplete="email"
              aria-invalid={!!errors.customerEmail}
              className={`form-field w-full px-3.5 border text-xs text-slate-900 transition-colors ${
                errors.customerEmail
                  ? 'border-rose-300 bg-rose-50/40'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
              }`}
            />
            <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          {errors.customerEmail && (
            <p role="alert" className="text-[11px] text-rose-600 font-medium">
              {errors.customerEmail}
            </p>
          )}
          <p className="text-[11px] text-slate-400">
            Hệ thống sẽ gửi mã hoặc lời mời tham gia gói vào hòm thư này.
          </p>
        </div>
      )}

      {/* Slot Months Selector */}
      {needsSlotMonths && (
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            Thời hạn gói (Tháng) <span className="text-rose-500">*</span>
          </label>
          <div className="flex flex-wrap gap-2 pt-0.5">
            {allowedMonths.map((m) => {
              const isSelected = inputs.slotMonths === m;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleMonthChange(m)}
                  className={`control px-3 text-xs font-semibold border transition-all justify-center ${
                    isSelected
                      ? 'border-brand-500 bg-brand-50 text-brand-700 ring-1 ring-brand-500/30'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {m} Tháng
                </button>
              );
            })}
          </div>
          {errors.slotMonths && (
            <p role="alert" className="text-[11px] text-rose-600 font-medium">
              {errors.slotMonths}
            </p>
          )}
        </div>
      )}

      {/* Customer Accounts Inputs for upgrade_account / multi-email invite */}
      {needsAccounts && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <label className="block text-xs font-semibold text-slate-700">
              {accountsAreEmails
                ? 'Danh sách email nhận lời mời kích hoạt'
                : 'Danh sách tài khoản cần nâng cấp'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <span className="text-[11px] text-slate-500">
              {accountsAreEmails
                ? `Yêu cầu ${quantity} email không trùng nhau`
                : `Yêu cầu ${quantity} tài khoản tương ứng số lượng mua`}
            </span>
          </div>

          <div className="space-y-2">
            {Array.from({ length: quantity }, (_, idx) => {
              const val = inputs.customerAccounts?.[idx] || '';
              return (
                <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 sm:text-slate-400 sm:w-20 shrink-0 sm:text-right">
                    {accountsAreEmails ? `Email ${idx + 1}:` : `Tài khoản ${idx + 1}:`}
                  </span>
                  <input
                    type={accountsAreEmails ? 'email' : 'text'}
                    disabled={disabled}
                    value={val}
                    onChange={(e) => handleAccountChange(idx, e.target.value)}
                    placeholder={
                      accountsAreEmails
                        ? `ví dụ: email_${idx + 1}@gmail.com`
                        : `ID / Username / Email tài khoản ${idx + 1}`
                    }
                    className="form-field w-full sm:flex-1 min-w-0 px-3 border border-slate-200 bg-slate-50/50 hover:border-slate-300 text-xs text-slate-900 transition-colors"
                  />
                </div>
              );
            })}
          </div>

          {errors.customerAccounts && (
            <p role="alert" className="text-[11px] text-rose-600 font-medium">
              {errors.customerAccounts}
            </p>
          )}
        </div>
      )}

      {/* Security and Privacy Notice (Strict Flat UI - hairline left border, subtle text) */}
      <div className="flex items-start gap-2 pt-1 border-t border-slate-100 text-[11px] text-slate-500">
        <Shield className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
        <span className="leading-relaxed">
          <strong>PhoStore bảo mật:</strong> Chúng tôi không bao giờ yêu cầu mật khẩu email hay mã
          xác thực OTP của bạn. Bạn chỉ cần nhập email hoặc tên tài khoản cần kích hoạt là đủ.
        </span>
      </div>
    </div>
  );
}
