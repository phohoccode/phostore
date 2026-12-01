'use client';

import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { OrderResolutionState, RefundRequestStatus } from '@sumistore/contracts';
import type { PaymentState } from '@/types/dashboard-view';
import { ActionBadge, StatusBadge, inferBadgeToneFromClasses, type BadgeTone } from '@/components/Badge';
import { COMPLIANCE_STATUS_META, PAYMENT_STATE_META } from '@/lib/formatters';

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

export interface ResolutionStatusBadgeProps {
  status: OrderResolutionState;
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

export function ResolutionStatusBadge({ status, className = '' }: ResolutionStatusBadgeProps) {
  const meta = RESOLUTION_STATE_META[status] || RESOLUTION_STATE_META.NONE;

  if (meta.isAction) {
    return (
      <ActionBadge tone="warning" title={meta.description} className={className}>
        {meta.label}
      </ActionBadge>
    );
  }

  return (
    <StatusBadge tone={meta.tone} title={meta.description} className={className}>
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
  labelOverride?: string;
  toneOverride?: BadgeTone;
  isAction?: boolean;
  title?: string;
  className?: string;
}

const REFUND_STATUS_META: Record<
  RefundRequestStatus,
  { label: string; tone: BadgeTone; isAction?: boolean }
> = {
  REQUESTED: { label: 'Chờ tiếp nhận', tone: 'warning', isAction: true },
  REVIEW: { label: 'Đang xem xét', tone: 'purple' },
  PENDING_CONFIRMATION: { label: 'Đang chờ xác nhận', tone: 'info' },
  REFUNDED: { label: 'Đã hoàn', tone: 'success' },
  REJECTED: { label: 'Đã từ chối', tone: 'neutral' },
};

export function RefundStatusBadge({
  status,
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
    <StatusBadge tone={resolvedTone} title={title} className={className}>
      {resolvedLabel}
    </StatusBadge>
  );
}
