'use client';

import React from 'react';
import {
  OrderStatus,
  ProductStatus,
  BotHealth,
} from '@/types/dashboard-view';
import {
  ORDER_STATUS_META,
  PRODUCT_STATUS_META,
  BOT_HEALTH_META,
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
    label: status,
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
    label: status,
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
    label: status,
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

