'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  ShieldAlert,
  ShieldCheck,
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
import {
  ORDER_STATUS_META,
  PRODUCT_STATUS_META,
  BOT_HEALTH_META,
  PAYMENT_STATE_META,
  COMPLIANCE_STATUS_META,
  PURCHASE_STATE_META,
  DELIVERY_STATE_META,
} from '@/lib/formatters';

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
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${meta.badgeClass} ${className}`}
    >
      {showDot && (
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`}
          aria-hidden="true"
        />
      )}
      <span>{meta.label}</span>
    </span>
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
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${meta.badgeClass} ${className}`}
    >
      {showDot && (
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`}
          aria-hidden="true"
        />
      )}
      <span>{meta.label}</span>
    </span>
  );
}

interface BotHealthBadgeProps {
  status: BotHealth;
  showDot?: boolean;
  className?: string;
}

export function BotHealthBadge({
  status,
  showDot = true,
  className = '',
}: BotHealthBadgeProps) {
  const meta = BOT_HEALTH_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: '',
  };

  return (
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${meta.badgeClass} ${className}`}
    >
      {showDot && (
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
          aria-hidden="true"
        />
      )}
      <span>{meta.label}</span>
    </span>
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
      case 'PENDING_PAYMENT':
      case 'PENDING':
        return <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0 animate-pulse" />;
      case 'CREATE_PENDING':
        return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 animate-pulse" />;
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
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${meta.badgeClass} ${className}`}
    >
      {showIcon && renderIcon()}
      <span>{meta.label}</span>
    </span>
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
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${meta.badgeClass} ${className}`}
    >
      <AlertOctagon className="w-3.5 h-3.5 text-amber-700 shrink-0" />
      <span>{meta.badge}</span>
    </span>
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
        return <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0 animate-pulse" />;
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
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${meta.badgeClass} ${className}`}
    >
      {showIcon && renderIcon()}
      <span>{meta.label}</span>
    </span>
  );
}

interface DeliveryStatusBadgeProps {
  status: DeliveryUiState;
  showIcon?: boolean;
  className?: string;
}

export function DeliveryStatusBadge({
  status,
  showIcon = true,
  className = '',
}: DeliveryStatusBadgeProps) {
  const meta = DELIVERY_STATE_META[status] || {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: '',
  };

  const renderIcon = () => {
    switch (status) {
      case 'DELIVERED':
        return <CheckCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
      case 'DELIVERING':
        return <Send className="w-3.5 h-3.5 text-indigo-600 shrink-0 animate-pulse" />;
      case 'READY':
        return <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0 animate-pulse" />;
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
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${meta.badgeClass} ${className}`}
    >
      {showIcon && renderIcon()}
      <span>{meta.label}</span>
    </span>
  );
}

