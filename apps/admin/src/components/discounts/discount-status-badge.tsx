'use client';

import React from 'react';
import { Tag, Globe, Lock, CheckCircle2, Clock, PauseCircle, AlertTriangle } from 'lucide-react';
import type { AdminDiscountCode } from '@sumistore/contracts';
import { formatVnd } from '@/lib/checkout-client';
import { StatusBadge, inferBadgeToneFromClasses } from '@/components/Badge';

export type DiscountComputedStatus = 'INACTIVE' | 'EXPIRED' | 'UPCOMING' | 'ACTIVE';

export function computeDiscountStatus(code: AdminDiscountCode): {
  status: DiscountComputedStatus;
  label: string;
  badgeClass: string;
  icon: React.ComponentType<{ className?: string }>;
} {
  if (!code.isActive) {
    return {
      status: 'INACTIVE',
      label: 'Tạm tắt',
      badgeClass:
        'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      icon: PauseCircle,
    };
  }

  const now = Date.now();
  const startsAtMs = Date.parse(code.startsAt);
  const expiresAtMs = code.expiresAt ? Date.parse(code.expiresAt) : null;

  if (expiresAtMs !== null && now > expiresAtMs) {
    return {
      status: 'EXPIRED',
      label: 'Hết hạn',
      badgeClass:
        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      icon: Clock,
    };
  }

  if (now < startsAtMs) {
    return {
      status: 'UPCOMING',
      label: 'Chưa bắt đầu',
      badgeClass:
        'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
      icon: Clock,
    };
  }

  return {
    status: 'ACTIVE',
    label: 'Đang hoạt động',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: CheckCircle2,
  };
}

export function DiscountStatusBadge({ code }: { code: AdminDiscountCode }) {
  const meta = computeDiscountStatus(code);
  const Icon = meta.icon;

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      icon={<Icon className="w-3.5 h-3.5" />}
      title={meta.label}
    >
      {meta.label}
    </StatusBadge>
  );
}

export function DiscountVisibilityBadge({ visibility }: { visibility: 'PUBLIC' | 'PRIVATE' }) {
  if (visibility === 'PUBLIC') {
    return (
      <StatusBadge tone="info" icon={<Globe className="w-3 h-3" />}>
        Công khai
      </StatusBadge>
    );
  }

  return (
    <StatusBadge tone="neutral" icon={<Lock className="w-3 h-3" />}>
      Riêng tư
    </StatusBadge>
  );
}

export function DiscountValueBadge({
  discountType,
  discountValue,
  maxDiscountVnd,
}: {
  discountType: 'PERCENT' | 'FIXED_VND';
  discountValue: number;
  maxDiscountVnd?: number | null;
}) {
  if (discountType === 'PERCENT') {
    return (
      <div className="flex flex-col">
        <span className="font-bold text-slate-900 dark:text-slate-100 text-sm tabular-nums">
          Giảm {discountValue}%
        </span>
        {maxDiscountVnd ? (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Tối đa {formatVnd(maxDiscountVnd)}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <span className="font-bold text-slate-900 dark:text-slate-100 text-sm tabular-nums">
      Giảm {formatVnd(discountValue)}
    </span>
  );
}

export function DiscountScopeBadge({
  scope,
  scopeIds,
}: {
  scope: 'ALL' | 'PRODUCTS' | 'CATEGORIES';
  scopeIds?: string[];
}) {
  const count = scopeIds?.length ?? 0;
  if (scope === 'ALL') {
    return (
      <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
        Toàn bộ sản phẩm
      </span>
    );
  }
  if (scope === 'PRODUCTS') {
    return (
      <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
        {count} sản phẩm được chọn
      </span>
    );
  }
  return (
    <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
      {count} danh mục được chọn
    </span>
  );
}
