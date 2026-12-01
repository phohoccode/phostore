'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCheck,
  Clock,
  HelpCircle,
  Package,
  PackageCheck,
  PackageX,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import type { DeliveryUiState, OrderStatus, PurchaseUiState } from '@/types/dashboard-view';
import { StatusBadge, inferBadgeToneFromClasses } from '@/components/Badge';
import {
  DELIVERY_STATE_META,
  ORDER_STATUS_META,
  PURCHASE_STATE_META,
} from '@/lib/formatters';
import { getPaidUndeliveredReason } from '@/lib/order-view';

interface OrderStatusBadgeProps {
  status: OrderStatus;
  className?: string;
}

export function OrderStatusBadge({ status, className = '' }: OrderStatusBadgeProps) {
  const meta = ORDER_STATUS_META[status] || {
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
          description: 'Sản phẩm đã chuẩn bị xong, sẵn sàng kích hoạt tải trên Website',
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
          label: 'Chưa rõ kết quả giao',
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
          description: 'Bot Telegram đang gửi tin nhắn giao hàng cho khách',
          badgeClass: baseMeta.badgeClass,
        };
      case 'READY':
        return {
          label: 'Sẵn sàng gửi',
          description: 'Sản phẩm đã chuẩn bị xong, đang chờ gửi qua Telegram bot',
          badgeClass: baseMeta.badgeClass,
        };
      case 'DELIVERY_FAILED':
        return {
          label: 'Gửi bot lỗi',
          description: 'Bot không gửi được tin nhắn (khách đã chặn bot hoặc lỗi trò chuyện)',
          badgeClass: baseMeta.badgeClass,
        };
      case 'DELIVERY_UNCERTAIN':
        return {
          label: 'Chưa rõ kết quả gửi',
          description: 'Mất kết nối với Telegram, chưa rõ kết quả gửi',
          badgeClass: baseMeta.badgeClass,
        };
      default:
        return baseMeta;
    }
  }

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
      title={info.subtext}
      className={className}
    >
      {info.label}
    </StatusBadge>
  );
}
