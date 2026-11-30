'use client';

import { useEffect, useMemo, useState } from 'react';
import type { AdminDataProvider } from './admin-data-provider';
import type { AdminDiscountCode, DiscountCodeInput } from '@sumistore/contracts';
import type { useNotifications } from './notifications';

type Notifications = ReturnType<typeof useNotifications>;

function toLocalDatetimeString(isoString?: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

function fromLocalDatetimeString(localString: string): string | null {
  if (!localString.trim()) return null;
  const date = new Date(localString);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function useDiscountForm(options: {
  isOpen: boolean;
  initialData?: AdminDiscountCode | null;
  dataProvider: AdminDataProvider;
  notifications: Notifications;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { isOpen, initialData, dataProvider, notifications, onClose, onSuccess } = options;
  const isEditing = Boolean(initialData);
  const isRulesLocked = useMemo(
    () =>
      Boolean(initialData && (initialData.usage.reserved > 0 || initialData.usage.redeemed > 0)),
    [initialData],
  );
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FIXED_VND'>('PERCENT');
  const [discountValue, setDiscountValue] = useState(10);
  const [maxDiscountVnd, setMaxDiscountVnd] = useState('');
  const [minOrderVnd, setMinOrderVnd] = useState(0);
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PRIVATE');
  const [scope, setScope] = useState<'ALL' | 'PRODUCTS' | 'CATEGORIES'>('ALL');
  const [scopeIds, setScopeIds] = useState<string[]>([]);
  const [totalUsageLimit, setTotalUsageLimit] = useState('');
  const [perCustomerLimit, setPerCustomerLimit] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  useEffect(() => {
    if (initialData) {
      setCode(initialData.code);
      setDiscountType(initialData.discountType);
      setDiscountValue(initialData.discountValue);
      setMaxDiscountVnd(
        initialData.maxDiscountVnd == null ? '' : String(initialData.maxDiscountVnd),
      );
      setMinOrderVnd(initialData.minOrderVnd || 0);
      setStartsAt(toLocalDatetimeString(initialData.startsAt));
      setExpiresAt(toLocalDatetimeString(initialData.expiresAt));
      setIsActive(initialData.isActive);
      setVisibility(initialData.visibility);
      setScope(initialData.scope);
      setScopeIds(initialData.scopeIds || []);
      setTotalUsageLimit(
        initialData.totalUsageLimit == null ? '' : String(initialData.totalUsageLimit),
      );
      setPerCustomerLimit(
        initialData.perCustomerLimit == null ? '' : String(initialData.perCustomerLimit),
      );
    } else {
      setCode('');
      setDiscountType('PERCENT');
      setDiscountValue(10);
      setMaxDiscountVnd('');
      setMinOrderVnd(0);
      setStartsAt(toLocalDatetimeString(new Date().toISOString()));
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

  const validateForm = () => {
    const nextErrors: Record<string, string> = {};
    if (isRulesLocked) {
      setErrors({});
      return true;
    }
    const normalizedCode = code.trim().toUpperCase();
    if (!normalizedCode) nextErrors.code = 'Vui lòng nhập mã giảm giá.';
    else if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(normalizedCode))
      nextErrors.code =
        'Mã phải từ 3 đến 32 ký tự, bắt đầu bằng chữ cái hoặc số, chỉ gồm chữ không dấu (A-Z), số (0-9), dấu _ hoặc -.';
    if (discountType === 'PERCENT') {
      if (!Number.isInteger(discountValue) || discountValue <= 0 || discountValue > 100)
        nextErrors.discountValue = 'Tỷ lệ giảm phần trăm phải là số nguyên từ 1 đến 100%.';
      if (
        maxDiscountVnd.trim() &&
        (!Number.isInteger(Number(maxDiscountVnd)) || Number(maxDiscountVnd) <= 0)
      )
        nextErrors.maxDiscountVnd = 'Số tiền giảm tối đa phải là số nguyên dương lớn hơn 0.';
    } else if (!Number.isInteger(discountValue) || discountValue <= 0) {
      nextErrors.discountValue = 'Số tiền giảm cố định phải là số nguyên dương lớn hơn 0 VNĐ.';
    }
    if (!Number.isInteger(minOrderVnd) || minOrderVnd < 0)
      nextErrors.minOrderVnd = 'Giá trị đơn tối thiểu không được âm.';
    if (!startsAt) nextErrors.startsAt = 'Vui lòng chọn thời điểm bắt đầu hiệu lực.';
    if (
      startsAt &&
      expiresAt &&
      Date.parse(fromLocalDatetimeString(expiresAt) || '') <=
        Date.parse(fromLocalDatetimeString(startsAt) || '')
    )
      nextErrors.expiresAt = 'Thời điểm kết thúc phải diễn ra sau thời điểm bắt đầu.';
    if (scope !== 'ALL' && scopeIds.length === 0)
      nextErrors.scopeIds = `Vui lòng chọn ít nhất một ${scope === 'PRODUCTS' ? 'sản phẩm' : 'danh mục'} được áp dụng.`;
    if (
      totalUsageLimit.trim() &&
      (!Number.isInteger(Number(totalUsageLimit)) || Number(totalUsageLimit) <= 0)
    )
      nextErrors.totalUsageLimit = 'Tổng lượt sử dụng phải là số nguyên dương.';
    if (
      perCustomerLimit.trim() &&
      (!Number.isInteger(Number(perCustomerLimit)) || Number(perCustomerLimit) <= 0)
    )
      nextErrors.perCustomerLimit = 'Lượt dùng mỗi khách hàng phải là số nguyên dương.';
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const buildPayload = (): DiscountCodeInput => ({
    code: code.trim().toUpperCase(),
    discountType,
    discountValue: Number(discountValue),
    maxDiscountVnd:
      discountType === 'PERCENT' && maxDiscountVnd.trim() ? Number(maxDiscountVnd) : null,
    minOrderVnd: Number(minOrderVnd) || 0,
    startsAt: fromLocalDatetimeString(startsAt)!,
    expiresAt: expiresAt ? fromLocalDatetimeString(expiresAt) : null,
    isActive,
    visibility,
    scope,
    scopeIds: scope === 'ALL' ? [] : scopeIds,
    totalUsageLimit: totalUsageLimit.trim() ? Number(totalUsageLimit) : null,
    perCustomerLimit: perCustomerLimit.trim() ? Number(perCustomerLimit) : null,
  });

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validateForm() || isSubmitting) return;
    setIsSubmitting(true);
    setConflictError(null);
    try {
      if (isEditing && initialData && isRulesLocked) {
        await dataProvider.patchDiscountCode(initialData.id, {
          revision: initialData.revision,
          isActive,
          visibility,
        });
        notifications.info('Thành công', 'Đã cập nhật trạng thái mã giảm giá thành công.');
      } else {
        const payload = buildPayload();
        if (isEditing && initialData) {
          await dataProvider.updateDiscountCode(initialData.id, {
            revision: initialData.revision,
            rules: payload,
          });
          notifications.info('Thành công', `Đã cập nhật mã giảm giá ${payload.code} thành công.`);
        } else {
          await dataProvider.createDiscountCode(payload);
          notifications.info('Thành công', `Đã tạo mã giảm giá ${payload.code} thành công.`);
        }
      }
      onSuccess();
      onClose();
    } catch (error: any) {
      if (error?.code === 'DISCOUNT_CONFLICT' || error?.statusCode === 409)
        setConflictError(
          'Xung đột phiên bản dữ liệu: Mã này vừa được chỉnh sửa bởi quản trị viên khác. Vui lòng làm mới danh sách.',
        );
      else if (error?.code === 'DISCOUNT_RULES_LOCKED')
        setConflictError(
          'Quy tắc đã khóa: Mã đã phát sinh lượt thanh toán hoặc giữ chỗ. Chỉ có thể bật/tắt hoặc đổi chế độ hiển thị.',
        );
      else if (error?.code === 'DISCOUNT_DUPLICATE_CODE')
        setErrors((current) => ({
          ...current,
          code: 'Mã giảm giá này đã tồn tại trong hệ thống. Vui lòng chọn mã khác.',
        }));
      else notifications.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    code,
    setCode,
    discountType,
    setDiscountType,
    discountValue,
    setDiscountValue,
    maxDiscountVnd,
    setMaxDiscountVnd,
    minOrderVnd,
    setMinOrderVnd,
    startsAt,
    setStartsAt,
    expiresAt,
    setExpiresAt,
    isActive,
    setIsActive,
    visibility,
    setVisibility,
    scope,
    setScope,
    scopeIds,
    setScopeIds,
    totalUsageLimit,
    setTotalUsageLimit,
    perCustomerLimit,
    setPerCustomerLimit,
    errors,
    isSubmitting,
    conflictError,
    isEditing,
    isRulesLocked,
    handleSubmit,
  };
}
