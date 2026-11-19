'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  ShieldAlert,
  AlertOctagon,
  Package,
  PackageCheck,
  PackageX,
  Send,
  CheckCheck,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';
import {
  OrderStatus,
  ProductStatus,
  BotHealth,
  PaymentState,
  PurchaseUiState,
  DeliveryUiState,
} from '@/types/dashboard-view';
import type { OrderResolutionState, RefundRequestStatus } from '@sumistore/contracts';
import {
  ORDER_STATUS_META,
  PRODUCT_STATUS_META,
  BOT_HEALTH_META,
  PAYMENT_STATE_META,
  COMPLIANCE_STATUS_META,
  PURCHASE_STATE_META,
  DELIVERY_STATE_META,
  formatDateTimeVi,
} from '@/lib/formatters';
import { getPaidUndeliveredReason } from '@/lib/order-view';
import { domainReasonLabel } from '@/lib/admin-display';
import {
  ActionBadge,
  CategoryBadge,
  FilterChip,
  StatusBadge,
  inferBadgeToneFromClasses,
  type BadgeTone,
} from './Badge';

export { ActionBadge, CategoryBadge, FilterChip, StatusBadge, inferBadgeToneFromClasses };
export type { BadgeTone };

interface OrderStatusBadgeProps {
  status: OrderStatus;
  showDot?: boolean;
  className?: string;
}

export function OrderStatusBadge({
  status,
  showDot = true,
  className = '',
}: OrderStatusBadgeProps) {
  const meta = ORDER_STATUS_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: '',
  };

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      dot={showDot}
      title={meta.description}
      className={className}
    >
      {meta.label}
    </StatusBadge>
  );
}

interface ProductStatusBadgeProps {
  status: ProductStatus;
  showDot?: boolean;
  className?: string;
}

export function ProductStatusBadge({
  status,
  showDot = true,
  className = '',
}: ProductStatusBadgeProps) {
  const meta = PRODUCT_STATUS_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: '',
  };

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      dot={showDot}
      title={meta.description}
      className={className}
    >
      {meta.label}
    </StatusBadge>
  );
}

interface BotHealthBadgeProps {
  status: BotHealth;
  showDot?: boolean;
  className?: string;
}

export function BotHealthBadge({ status, showDot = true, className = '' }: BotHealthBadgeProps) {
  const meta = BOT_HEALTH_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: '',
  };

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      dot={showDot}
      title={meta.description}
      className={className}
    >
      {meta.label}
    </StatusBadge>
  );
}

interface PaymentStatusBadgeProps {
  status: PaymentState;
  showIcon?: boolean;
  className?: string;
}

export function PaymentStatusBadge({
  status,
  showIcon = true,
  className = '',
}: PaymentStatusBadgeProps) {
  const meta = PAYMENT_STATE_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: '',
  };

  const renderIcon = () => {
    switch (status) {
      case 'PAID':
        return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
      case 'PENDING':
        return <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
      case 'CREATE_PENDING':
        return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
      case 'CREATE_UNKNOWN':
        return <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
      case 'PAYMENT_REVIEW':
        return <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />;
      case 'EXPIRED':
        return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
      case 'CANCELED':
        return <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
      case 'FAILED':
        return <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
      default:
        return null;
    }
  };

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      icon={showIcon ? renderIcon() : undefined}
      title={meta.description}
      className={className}
    >
      {meta.label}
    </StatusBadge>
  );
}

export function ComplianceBadge({
  status: _status,
  className = '',
}: {
  status?: string;
  className?: string;
}) {
  const meta = COMPLIANCE_STATUS_META.PLATFORM_COMPLIANCE_BLOCKED;
  return (
    <ActionBadge
      tone="warning"
      icon={<AlertOctagon className="w-3.5 h-3.5 text-amber-700 shrink-0" />}
      title={meta.description}
      className={className}
    >
      {meta.badge}
    </ActionBadge>
  );
}

interface PurchaseStatusBadgeProps {
  status: PurchaseUiState;
  showIcon?: boolean;
  className?: string;
}

export function PurchaseStatusBadge({
  status,
  showIcon = true,
  className = '',
}: PurchaseStatusBadgeProps) {
  const meta = PURCHASE_STATE_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: '',
  };

  const renderIcon = () => {
    switch (status) {
      case 'CONFIRMED':
        return <PackageCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
      case 'PURCHASING':
        return <RefreshCw className="w-3.5 h-3.5 text-amber-600 shrink-0 animate-spin" />;
      case 'QUEUED':
        return <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
      case 'RECONCILING':
        return <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />;
      case 'PURCHASE_FAILED':
        return <PackageX className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
      case 'NOT_STARTED':
      default:
        return <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
  };

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      icon={showIcon ? renderIcon() : undefined}
      title={meta.description}
      className={className}
    >
      {meta.label}
    </StatusBadge>
  );
}

export interface DeliveryStatusBadgeProps {
  status: DeliveryUiState;
  showIcon?: boolean;
  className?: string;
  channel?: 'WEBSITE' | 'TELEGRAM' | 'UNKNOWN' | string | null;
  readyToDownload?: boolean;
}

export function getContextualDeliveryMeta(
  status: DeliveryUiState,
  channel?: 'WEBSITE' | 'TELEGRAM' | 'UNKNOWN' | string | null,
  readyToDownload?: boolean,
): { label: string; description: string; badgeClass: string } {
  const baseMeta = DELIVERY_STATE_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Chưa xác định trạng thái giao hàng',
  };

  if (channel === 'WEBSITE') {
    switch (status) {
      case 'DELIVERED':
        return {
          label: readyToDownload ? 'Sẵn sàng tải' : 'Đã giao',
          description: 'Sản phẩm đã sẵn sàng nhận và kích hoạt trên Website',
          badgeClass: baseMeta.badgeClass,
        };
      case 'DELIVERING':
        return {
          label: 'Đang cấp quyền',
          description: 'Đang xử lý cấp quyền nhận hàng trên Website',
          badgeClass: baseMeta.badgeClass,
        };
      case 'READY':
        return {
          label: 'Sẵn sàng cấp quyền',
          description: 'Key đã chuẩn bị xong, sẵn sàng kích hoạt tải Website',
          badgeClass: baseMeta.badgeClass,
        };
      case 'DELIVERY_FAILED':
        return {
          label: 'Cấp quyền lỗi',
          description: 'Cấp quyền nhận hàng trên Website thất bại. Cần kiểm tra lại!',
          badgeClass: baseMeta.badgeClass,
        };
      case 'DELIVERY_UNCERTAIN':
        return {
          label: 'Giao bất định',
          description: 'Chưa xác nhận được kết quả cấp quyền Website',
          badgeClass: baseMeta.badgeClass,
        };
      default:
        return baseMeta;
    }
  }

  if (channel === 'TELEGRAM') {
    switch (status) {
      case 'DELIVERED':
        return {
          label: 'Đã giao',
          description: 'Khách hàng đã nhận được sản phẩm trong bot Telegram',
          badgeClass: baseMeta.badgeClass,
        };
      case 'DELIVERING':
        return {
          label: 'Đang gửi bot',
          description: 'Bot Telegram đang thực hiện gửi tin nhắn chứa mã cho khách',
          badgeClass: baseMeta.badgeClass,
        };
      case 'READY':
        return {
          label: 'Sẵn sàng gửi',
          description: 'Key đã mã hóa xong, đang xếp hàng gửi qua Telegram bot',
          badgeClass: baseMeta.badgeClass,
        };
      case 'DELIVERY_FAILED':
        return {
          label: 'Gửi bot lỗi',
          description: 'Bot không gửi được tin nhắn (khách đã chặn bot hoặc lỗi chat)',
          badgeClass: baseMeta.badgeClass,
        };
      case 'DELIVERY_UNCERTAIN':
        return {
          label: 'Gửi bất định',
          description: 'Mất kết nối với Telegram API, chưa rõ kết quả gửi',
          badgeClass: baseMeta.badgeClass,
        };
      default:
        return baseMeta;
    }
  }

  // Unknown or neutral channel
  return baseMeta;
}

export function DeliveryStatusBadge({
  status,
  showIcon = true,
  className = '',
  channel,
  readyToDownload,
}: DeliveryStatusBadgeProps) {
  const meta = getContextualDeliveryMeta(status, channel, readyToDownload);

  const renderIcon = () => {
    switch (status) {
      case 'DELIVERED':
        return <CheckCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
      case 'DELIVERING':
        return <Send className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
      case 'READY':
        return <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
      case 'DELIVERY_UNCERTAIN':
        return <HelpCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />;
      case 'DELIVERY_FAILED':
        return <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
      case 'NOT_STARTED':
      default:
        return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
  };

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(meta.badgeClass)}
      icon={showIcon ? renderIcon() : undefined}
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
      <StatusBadge tone="success" dot title={tooltip} className={className}>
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
      <StatusBadge tone="danger" dot title={tooltip} className={className}>
        {label}
      </StatusBadge>
    );
  }

  // UNKNOWN / null / other -> Chưa xác minh (không gọi là hết hàng)
  const tooltip = checkedAt
    ? `Chưa xác minh tồn kho nguồn. Lần thử: ${formatDateTimeVi(checkedAt)}`
    : 'Chưa xác minh tồn kho nguồn.';
  return (
    <StatusBadge tone="neutral" dot title={tooltip} className={className}>
      Chưa xác minh
    </StatusBadge>
  );
}

export interface PaidUndeliveredBadgeProps {
  order: {
    paymentStatus?: string;
    status?: string;
    purchaseState?: string;
    deliveryState?: string;
    errorReason?: string | null;
    safeReasonCode?: string | null;
    needsAttention?: boolean;
  };
  className?: string;
}

export function PaidUndeliveredBadge({ order, className = '' }: PaidUndeliveredBadgeProps) {
  const info = getPaidUndeliveredReason(order);
  if (!info) return null;

  return (
    <StatusBadge
      tone={inferBadgeToneFromClasses(info.badgeClass)}
      dot
      title={info.subtext}
      className={className}
    >
      {info.label}
    </StatusBadge>
  );
}

export interface ResolutionStatusBadgeProps {
  status: OrderResolutionState;
  showDot?: boolean;
  className?: string;
}

const RESOLUTION_STATE_META: Record<
  OrderResolutionState,
  { label: string; tone: BadgeTone; description: string; isAction?: boolean }
> = {
  NEEDS_REVIEW: {
    label: 'Cần xử lý',
    tone: 'warning',
    description: 'Đơn hàng cần quản trị viên xem xét xử lý',
    isAction: true,
  },
  RECONCILING: {
    label: 'Đang đối soát',
    tone: 'warning',
    description: 'Đang đối soát trạng thái với nhà cung cấp',
  },
  SUPPLIER_UNKNOWN: {
    label: 'Đang đối soát',
    tone: 'warning',
    description: 'Chưa rõ kết quả mua từ nguồn, đang đối soát',
  },
  REFUND_REQUESTED: {
    label: 'Yêu cầu hoàn tiền',
    tone: 'danger',
    description: 'Khách hàng đã gửi yêu cầu hoàn tiền',
  },
  REFUND_REVIEW: {
    label: 'Đang xác minh hoàn',
    tone: 'purple',
    description: 'Admin đang xem xét yêu cầu hoàn tiền',
  },
  REFUND_PENDING_CONFIRMATION: {
    label: 'Đang chờ xác nhận',
    tone: 'info',
    description: 'Đã lưu chứng từ hoàn tiền, đang chờ đối tác xác nhận',
  },
  REFUNDED: {
    label: 'Đã hoàn tiền',
    tone: 'success',
    description: 'Đã hoàn tất hoàn tiền',
  },
  RESOLVED_DELIVERED: {
    label: 'Đã giao',
    tone: 'success',
    description: 'Đã giao hàng thành công',
  },
  NONE: {
    label: 'Bình thường',
    tone: 'neutral',
    description: 'Không có yêu cầu xử lý',
  },
};

export function ResolutionStatusBadge({
  status,
  showDot = true,
  className = '',
}: ResolutionStatusBadgeProps) {
  const meta = RESOLUTION_STATE_META[status] || RESOLUTION_STATE_META.NONE;

  if (meta.isAction) {
    return (
      <ActionBadge tone="warning" title={meta.description} className={className}>
        {meta.label}
      </ActionBadge>
    );
  }

  return (
    <StatusBadge tone={meta.tone} dot={showDot} title={meta.description} className={className}>
      {meta.label}
    </StatusBadge>
  );
}

export function OverdueBadge({ className = '' }: { className?: string }) {
  return (
    <ActionBadge
      tone="danger"
      title="Đơn hàng đã quá hạn mục tiêu xử lý 24 giờ"
      className={className}
    >
      Quá hạn 24h
    </ActionBadge>
  );
}

export interface RefundStatusBadgeProps {
  status: RefundRequestStatus;
  showDot?: boolean;
  labelOverride?: string;
  toneOverride?: BadgeTone;
  isAction?: boolean;
  title?: string;
  className?: string;
}

const REFUND_STATUS_META: Record<RefundRequestStatus, { label: string; tone: BadgeTone; isAction?: boolean }> = {
  REQUESTED: { label: 'Chờ tiếp nhận', tone: 'warning', isAction: true },
  REVIEW: { label: 'Đang xem xét', tone: 'purple' },
  PENDING_CONFIRMATION: { label: 'Đang chờ xác nhận', tone: 'info' },
  REFUNDED: { label: 'Đã hoàn', tone: 'success' },
  REJECTED: { label: 'Đã từ chối', tone: 'neutral' },
};

export function RefundStatusBadge({
  status,
  showDot = true,
  labelOverride,
  toneOverride,
  isAction,
  title,
  className = '',
}: RefundStatusBadgeProps) {
  const meta = REFUND_STATUS_META[status] || REFUND_STATUS_META.REQUESTED;
  const resolvedLabel = labelOverride ?? meta.label;
  const resolvedTone = toneOverride ?? meta.tone;
  const useActionBadge = isAction ?? Boolean(meta.isAction);

  if (useActionBadge) {
    const actionTone: Extract<BadgeTone, 'warning' | 'danger' | 'info' | 'neutral'> =
      resolvedTone === 'danger' || resolvedTone === 'info' || resolvedTone === 'neutral'
        ? resolvedTone
        : 'warning';
    return (
      <ActionBadge tone={actionTone} title={title} className={className}>
        {resolvedLabel}
      </ActionBadge>
    );
  }

  return (
    <StatusBadge tone={resolvedTone} dot={showDot} title={title} className={className}>
      {resolvedLabel}
    </StatusBadge>
  );
}

/* -------------------------------------------------------------------------- */
/*                               CHANNEL BADGE                                */
/* -------------------------------------------------------------------------- */

export type AdminChannel = 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';

export const CHANNEL_META: Record<AdminChannel, { label: string; shortLabel: string; tone: BadgeTone; title: string }> = {
  WEBSITE: {
    label: 'Website',
    shortLabel: 'Website',
    tone: 'success',
    title: 'Kênh Website (payOS VietQR)',
  },
  TELEGRAM_QR: {
    label: 'Telegram Bot',
    shortLabel: 'Telegram QR',
    tone: 'info',
    title: 'Kênh Telegram Bot (payOS VietQR)',
  },
  TELEGRAM_STARS: {
    label: 'Telegram Stars',
    shortLabel: 'Stars',
    tone: 'warning',
    title: 'Kênh Telegram Stars',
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
  showDot?: boolean;
  short?: boolean;
  className?: string;
}

export function ChannelBadge({
  channel,
  showDot = true,
  short = false,
  className = '',
}: ChannelBadgeProps) {
  const key: AdminChannel = channel && channel in CHANNEL_META ? (channel as AdminChannel) : 'UNKNOWN';
  const meta = CHANNEL_META[key];

  return (
    <StatusBadge
      tone={meta.tone}
      dot={showDot}
      title={meta.title}
      className={className}
    >
      {short ? meta.shortLabel : meta.label}
    </StatusBadge>
  );
}

export interface SupplierBadgeProps {
  supplierId?: string | null;
  supplierName?: string | null;
  supplierTitle?: string | null;
  className?: string;
  showDot?: boolean;
}

export function SupplierBadge({
  supplierId,
  supplierName,
  supplierTitle,
  className = '',
  showDot = true,
}: SupplierBadgeProps) {
  const normalizedId = (supplierId || '').toLowerCase().trim();
  const isCanboso = normalizedId === 'canboso';
  const isVuavia = normalizedId === 'vuavia';
  const isSumistore = normalizedId === 'sumistore' || (!normalizedId && !isCanboso && !isVuavia);

  const label =
    supplierTitle ||
    supplierName ||
    (isCanboso ? 'CanBoSo' : isVuavia ? 'Vuavia' : isSumistore ? 'SumiStore' : supplierId || 'Đối tác');
  const tone: BadgeTone = isCanboso ? 'purple' : isVuavia ? 'brand' : isSumistore ? 'info' : 'neutral';
  const title = `Nguồn hàng: ${label}`;

  return (
    <StatusBadge
      tone={tone}
      dot={showDot}
      title={title}
      className={className}
    >
      {label}
    </StatusBadge>
  );
}

export interface DeliveryTypeBadgeProps {
  deliveryType?: 'AUTO' | 'MANUAL' | string | null;
  className?: string;
}

export function DeliveryTypeBadge({
  deliveryType,
  className = '',
}: DeliveryTypeBadgeProps) {
  if (!deliveryType) return null;
  const normalized = deliveryType.toUpperCase().trim();
  const isAuto = normalized === 'AUTO';
  const label = isAuto ? 'Giao tự động' : normalized === 'MANUAL' ? 'Giao thủ công' : deliveryType;
  const tone: BadgeTone = isAuto ? 'success' : 'warning';
  const title = `Hình thức giao hàng nguồn: ${deliveryType} (${label})`;

  return (
    <StatusBadge
      tone={tone}
      title={title}
      className={className}
    >
      {label}
    </StatusBadge>
  );
}

export interface ProductTypeBadgeProps {
  type?: string | null;
  productType?: string | null;
  className?: string;
}

export function ProductTypeBadge({
  type,
  productType,
  className = '',
}: ProductTypeBadgeProps) {
  const targetType = productType || type;
  const normalized = (targetType || '').toLowerCase().trim();
  const meta: { label: string; tone: BadgeTone; title: string } =
    normalized === 'slot' || normalized === 'slot_chatgpt_business'
      ? { label: 'Slot dùng chung', tone: 'info', title: 'Sản phẩm dạng slot, cần email kích hoạt' }
      : normalized === 'upgrade_account'
        ? { label: 'Nâng cấp chính chủ', tone: 'brand', title: 'Nâng cấp tài khoản, cần danh sách tài khoản khách' }
        : normalized === 'account'
          ? { label: 'Tài khoản', tone: 'neutral', title: 'Tài khoản cấp sẵn' }
          : { label: type ? `Loại: ${type}` : 'Tiêu chuẩn', tone: 'neutral', title: 'Sản phẩm tiêu chuẩn' };

  return (
    <StatusBadge
      tone={meta.tone}
      title={meta.title}
      className={className}
    >
      {meta.label}
    </StatusBadge>
  );
}
