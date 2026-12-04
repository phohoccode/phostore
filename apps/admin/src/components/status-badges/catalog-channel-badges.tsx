'use client';

import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { BotHealth, ProductStatus } from '@/types/dashboard-view';
import { ActionBadge, StatusBadge, inferBadgeToneFromClasses, type BadgeTone } from '@/components/Badge';
import { domainReasonLabel } from '@/lib/admin-display';
import {
  BOT_HEALTH_META,
  PRODUCT_STATUS_META,
  formatDateTimeVi,
} from '@/lib/formatters';

interface ProductStatusBadgeProps {
  status: ProductStatus;
  className?: string;
}

export function ProductStatusBadge({ status, className = '' }: ProductStatusBadgeProps) {
  const meta = PRODUCT_STATUS_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: '',
  };

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      title={meta.description}
      className={className}
    >
      {meta.label}
    </StatusBadge>
  );
}

interface BotHealthBadgeProps {
  status: BotHealth;
  className?: string;
}

export function BotHealthBadge({ status, className = '' }: BotHealthBadgeProps) {
  const meta = BOT_HEALTH_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: '',
  };

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      title={meta.description}
      className={className}
    >
      {meta.label}
    </StatusBadge>
  );
}

export interface SupplierStockBadgeProps {
  stale?: boolean;
  status?: 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN' | 'UPDATING' | string | null;
  availableStock?: number | null;
  reason?: string | null;
  checkedAt?: string | null;
  className?: string;
}

export function SupplierStockBadge({
  stale,
  status,
  availableStock,
  reason,
  checkedAt,
  className = '',
}: SupplierStockBadgeProps) {
  if (status === 'UPDATING') {
    return (
      <StatusBadge
        tone="info"
        icon={<RefreshCw className="w-3 h-3 text-blue-600 shrink-0 animate-spin" />}
        title="Đang cập nhật tồn kho từ nguồn hàng"
        className={className}
      >
        Đang cập nhật
      </StatusBadge>
    );
  }

  if (stale || status === 'INSUFFICIENT_QTY') {
    const label = stale ? 'Dữ liệu cũ · Cần kiểm tra' : 'Không đủ số lượng';
    const tooltip = checkedAt
      ? `${label}. Lần kiểm tra: ${formatDateTimeVi(checkedAt)}`
      : `${label}. Chưa có thời điểm kiểm tra`;
    return (
      <ActionBadge tone="warning" title={tooltip} maxWidthClass="max-w-[230px]" className={className}>
        {label}
      </ActionBadge>
    );
  }

  if (status === 'IN_STOCK' && availableStock !== 0) {
    const qtyText =
      availableStock !== null && availableStock !== undefined ? ` (${availableStock})` : '';
    const tooltip = checkedAt
      ? `Nguồn còn hàng${qtyText}. Cập nhật: ${formatDateTimeVi(checkedAt)}`
      : `Nguồn còn hàng${qtyText}`;
    return (
      <StatusBadge tone="success" title={tooltip} className={className}>
        Còn hàng{qtyText}
      </StatusBadge>
    );
  }

  if (status === 'OUT_OF_STOCK' || availableStock === 0) {
    const label = `Nguồn tạm hết hàng${availableStock === 0 ? ' (0)' : ''}`;
    const tooltip = reason
      ? `Nguồn tạm hết hàng. ${domainReasonLabel(reason)}`
      : 'Nguồn tạm hết hàng.';
    return (
      <StatusBadge tone="danger" title={tooltip} className={className}>
        {label}
      </StatusBadge>
    );
  }

  const tooltip = checkedAt
    ? `Chưa xác minh tồn kho nguồn. Lần thử: ${formatDateTimeVi(checkedAt)}`
    : 'Chưa xác minh tồn kho nguồn.';
  return (
    <StatusBadge tone="neutral" title={tooltip} className={className}>
      Chưa xác minh
    </StatusBadge>
  );
}

export type AdminChannel = 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';

export const CHANNEL_META: Record<
  AdminChannel,
  { label: string; shortLabel: string; tone: BadgeTone; title: string }
> = {
  WEBSITE: {
    label: 'Website',
    shortLabel: 'Website',
    tone: 'success',
    title: 'Website',
  },
  TELEGRAM_QR: {
    label: 'Telegram Bot',
    shortLabel: 'Telegram QR',
    tone: 'info',
    title: 'Telegram Bot',
  },
  TELEGRAM_STARS: {
    label: 'Telegram Stars',
    shortLabel: 'Stars',
    tone: 'warning',
    title: 'Telegram Stars',
  },
  UNKNOWN: {
    label: 'Chưa xác định',
    shortLabel: 'Chưa rõ',
    tone: 'neutral',
    title: 'Chưa xác định kênh bán (cần rà soát)',
  },
};

export interface ChannelBadgeProps {
  channel?: AdminChannel | string | null;
  short?: boolean;
  className?: string;
}

export function ChannelBadge({ channel, short = false, className = '' }: ChannelBadgeProps) {
  const key: AdminChannel = channel && channel in CHANNEL_META ? (channel as AdminChannel) : 'UNKNOWN';
  const meta = CHANNEL_META[key];

  return (
    <StatusBadge tone={meta.tone} title={meta.title} className={className}>
      {short ? meta.shortLabel : meta.label}
    </StatusBadge>
  );
}

export interface SupplierBadgeProps {
  supplierId?: string | null;
  supplierName?: string | null;
  supplierTitle?: string | null;
  className?: string;
}

export function SupplierBadge({
  supplierId,
  supplierName,
  supplierTitle,
  className = '',
}: SupplierBadgeProps) {
  const normalizedId = (supplierId || '').toLowerCase().trim();
  const isCanboso = normalizedId === 'canboso';
  const isVuavia = normalizedId === 'vuavia';
  const isNghienai = normalizedId === 'nghienai';
  const isLehai = normalizedId === 'lehai';
  const isSumistore =
    normalizedId === 'sumistore' ||
    (!normalizedId && !isCanboso && !isVuavia && !isNghienai && !isLehai);

  const label = isVuavia
    ? 'Vuavia'
    : isNghienai
      ? 'NghienAI'
      : isLehai
        ? 'LeHai Premium'
        : supplierTitle ||
          supplierName ||
          (isCanboso ? 'CanBoSo' : isSumistore ? 'SumiStore' : supplierId || 'Đối tác');
  const tone: BadgeTone = isCanboso
    ? 'purple'
    : isVuavia
      ? 'brand'
      : isNghienai
        ? 'success'
        : isLehai
          ? 'warning'
          : isSumistore
            ? 'info'
            : 'neutral';

  return (
    <StatusBadge tone={tone} title={`Nguồn hàng: ${label}`} className={className}>
      {label}
    </StatusBadge>
  );
}

export interface DeliveryTypeBadgeProps {
  deliveryType?: 'AUTO' | 'MANUAL' | string | null;
  className?: string;
}

export function DeliveryTypeBadge({ deliveryType, className = '' }: DeliveryTypeBadgeProps) {
  if (!deliveryType) return null;
  const normalized = deliveryType.toUpperCase().trim();
  const isAuto = normalized === 'AUTO';
  const label = isAuto ? 'Giao tự động' : normalized === 'MANUAL' ? 'Giao thủ công' : deliveryType;
  const tone: BadgeTone = isAuto ? 'success' : 'warning';
  const title = `Hình thức giao hàng nguồn: ${deliveryType} (${label})`;

  return (
    <StatusBadge tone={tone} title={title} className={className}>
      {label}
    </StatusBadge>
  );
}

export interface ProductTypeBadgeProps {
  type?: string | null;
  productType?: string | null;
  className?: string;
}

export function ProductTypeBadge({ type, productType, className = '' }: ProductTypeBadgeProps) {
  const targetType = productType || type;
  const normalized = (targetType || '').toLowerCase().trim();
  const meta: { label: string; tone: BadgeTone; title: string } =
    normalized === 'slot' || normalized === 'slot_chatgpt_business'
      ? { label: 'Slot dùng chung', tone: 'info', title: 'Sản phẩm dạng slot, cần email kích hoạt' }
      : normalized === 'upgrade_account'
        ? {
            label: 'Nâng cấp chính chủ',
            tone: 'brand',
            title: 'Nâng cấp tài khoản, cần danh sách tài khoản khách',
          }
        : normalized === 'account'
          ? { label: 'Tài khoản', tone: 'neutral', title: 'Tài khoản cấp sẵn' }
          : { label: 'Tiêu chuẩn', tone: 'neutral', title: 'Sản phẩm tiêu chuẩn' };

  return (
    <StatusBadge tone={meta.tone} title={meta.title} className={className}>
      {meta.label}
    </StatusBadge>
  );
}
