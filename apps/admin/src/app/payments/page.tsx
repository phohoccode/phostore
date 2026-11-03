'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  CreditCard,
  Search,
  Filter,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShieldAlert,
  ChevronRight,
  ExternalLink,
  Sparkles,
  ArrowUpDown,
  Lock,
  AlertOctagon,
  Eye,
  Info,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { KpiCard } from '@/components/KpiCard';
import { PaymentStatusBadge, ComplianceBadge } from '@/components/StatusBadge';
import { PaymentDetailDrawer } from '@/components/PaymentDetailDrawer';
import { LoadingSkeletonCard, LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import {
  INITIAL_PAYMENTS,
  INITIAL_PAYMENTS_SUMMARY,
  INITIAL_CONNECTOR_STATUS,
} from '@/lib/mock-dashboard';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatShortDateTimeVi,
  COMPLIANCE_STATUS_META,
} from '@/lib/formatters';
import { AdminPayment, PaymentState } from '@/types/dashboard-view';
import { useAdminAuth } from '@/lib/auth-context';
import { getAdminDataProvider } from '@/lib/admin-data-provider';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';
type DateRange = 'TODAY' | '7DAYS' | '30DAYS' | 'ALL';

function PaymentsContent() {
  const { dataMode, token } = useAdminAuth();
  const dataProvider = getAdminDataProvider(dataMode, token);
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'reconciliation' ? 'reconciliation' : 'all';

  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [payments, setPayments] = useState<AdminPayment[]>(INITIAL_PAYMENTS);
  const [summary, setSummary] = useState(INITIAL_PAYMENTS_SUMMARY);
  const [activeTab, setActiveTab] = useState<'all' | 'reconciliation'>(initialTab);
  const [statusFilter, setStatusFilter] = useState<PaymentState | 'ALL'>('ALL');
  const [dateRange, setDateRange] = useState<DateRange>('TODAY');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPayment, setSelectedPayment] = useState<AdminPayment | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  // Real backend integration in LOCAL_REAL_READ mode
  useEffect(() => {
    let isMounted = true;
    if (dataMode === 'LOCAL_REAL_READ') {
      Promise.allSettled([
        dataProvider.getPayments({ page: currentPage, limit: pageSize }),
        dataProvider.getPaymentSummary(),
      ]).then(([pRes, sRes]) => {
        if (!isMounted) return;
        if (pRes.status === 'fulfilled') {
          const mapped: AdminPayment[] = pRes.value.items.map((i) => ({
            id: i.id,
            orderCode: i.publicCode,
            customerTg: 'Khách Telegram',
            productTitle: i.title,
            amountVnd: i.amountVnd,
            status: i.status as any,
            createdAt: i.createdAt,
            expiresAt: i.expiresAt,
            paidAt: i.status === 'PAID' ? i.updatedAt : null,
            payosOrderCode: i.publicCode,
            payosPaymentLinkId: i.token,
            safeTransactionRef: `TX-${i.id.slice(0, 8)}`,
            isChecksumVerified: true,
            isIdempotentProcessed: true,
            complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
            isTestMode: true,
            timeline: [],
          }));
          setPayments(mapped);
          if (mapped.length === 0) setViewMode('EMPTY');
        }
        if (sRes.status === 'fulfilled') {
          setSummary({
            pendingCount: 0,
            paidCount: sRes.value.paidCount,
            expiredCount: 0,
            reviewCount: sRes.value.reviewCount,
            totalCollectedVnd: sRes.value.paidAmountVnd,
            pendingAmountVnd: 0,
          });
        }
      });
    }
    return () => {
      isMounted = false;
    };
  }, [dataMode, dataProvider, currentPage, pageSize]);

  // Filtered payments computation
  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      // Tab filter
      if (activeTab === 'reconciliation') {
        const isRecon = p.status === 'PAYMENT_REVIEW' || p.status === 'FAILED' || Boolean(p.reconciliationReason);
        if (!isRecon) return false;
      }

      // Status filter
      if (statusFilter !== 'ALL' && p.status !== statusFilter) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesCode = p.orderCode.toLowerCase().includes(q);
        const matchesTg = p.customerTg.toLowerCase().includes(q);
        const matchesProduct = p.productTitle.toLowerCase().includes(q);
        const matchesRef = p.safeTransactionRef.toLowerCase().includes(q);
        if (!matchesCode && !matchesTg && !matchesProduct && !matchesRef) {
          return false;
        }
      }

      return true;
    });
  }, [payments, activeTab, statusFilter, searchQuery]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / pageSize));
  const paginatedPayments = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredPayments.slice(start, start + pageSize);
  }, [filteredPayments, currentPage, pageSize]);

  const handleSelectPayment = (payment: AdminPayment) => {
    setSelectedPayment(payment);
    setIsDrawerOpen(true);
  };

  const handleSimulateReconcileDemo = (paymentId: string) => {
    setPayments((prev) =>
      prev.map((p) =>
        p.id === paymentId
          ? {
              ...p,
              status: 'PAID',
              reconciliationReason: null,
              isChecksumVerified: true,
              timeline: [
                ...p.timeline,
                {
                  step: 'Quản trị viên đã xác nhận đối soát hợp lệ (Demo)',
                  time: 'Vừa xong',
                  status: 'completed',
                  note: 'Chuyển trạng thái sang PAID trong phiên demo.',
                },
              ],
            }
          : p
      )
    );
    if (selectedPayment && selectedPayment.id === paymentId) {
      setSelectedPayment((prev) =>
        prev
          ? {
              ...prev,
              status: 'PAID',
              reconciliationReason: null,
              isChecksumVerified: true,
            }
          : null
      );
    }
  };

  const reconciliationCount = payments.filter(
    (p) => p.status === 'PAYMENT_REVIEW' || p.status === 'FAILED' || Boolean(p.reconciliationReason)
  ).length;

  return (
    <div className="space-y-6">
      {/* Platform Compliance Blocked Warning Callout */}
      <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200/80 shadow-subtle flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center shrink-0 border border-amber-200">
            <AlertOctagon className="w-5 h-5 text-amber-700" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-sm text-amber-950">
                {COMPLIANCE_STATUS_META.PLATFORM_COMPLIANCE_BLOCKED.title}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-900 border border-amber-300 uppercase">
                PLATFORM_COMPLIANCE_BLOCKED
              </span>
            </div>
            <p className="text-xs text-amber-900/90 leading-relaxed max-w-4xl">
              Chính sách Telegram yêu cầu phân phối sản phẩm số trong Bot phải dùng Telegram Stars. Kênh VietQR qua cổng payOS trong bot hiện tại hoạt động ở <strong>chế độ Thử nghiệm nội bộ (Test-Only / Sandbox)</strong>, không đủ điều kiện pháp lý/nền tảng để bật Production trực tiếp.
            </p>
          </div>
        </div>

        <Link
          href="/settings"
          className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-amber-200/80 hover:bg-amber-300/80 text-amber-950 border border-amber-300 transition-colors shrink-0 text-center"
        >
          Chi tiết Cài đặt Tuân thủ
        </Link>
      </div>

      {/* Top Demo State Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Sparkles className="w-4 h-4 text-brand-600" />
          <span className="font-semibold text-slate-800">Trạng thái Kiểm thử P04:</span>
          <span className="text-slate-400 hidden sm:inline">(Mô phỏng dữ liệu giao dịch payOS)</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('NORMAL')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
              viewMode === 'NORMAL'
                ? 'bg-brand-500 text-white font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Dữ liệu mẫu
          </button>
          <button
            type="button"
            onClick={() => setViewMode('LOADING')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
              viewMode === 'LOADING'
                ? 'bg-brand-500 text-white font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Chế độ Tải (Skeleton)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('EMPTY')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
              viewMode === 'EMPTY'
                ? 'bg-brand-500 text-white font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Chế độ Trống (Empty)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('ERROR')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
              viewMode === 'ERROR'
                ? 'bg-rose-600 text-white font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Chế độ Lỗi (Error)
          </button>
        </div>
      </div>

      {viewMode === 'LOADING' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <LoadingSkeletonCard />
            <LoadingSkeletonCard />
            <LoadingSkeletonCard />
            <LoadingSkeletonCard />
          </div>
          <LoadingSkeletonTable rows={6} />
        </div>
      ) : viewMode === 'ERROR' ? (
        <ErrorState
          title="Không thể tải danh sách giao dịch thanh toán"
          message="Lỗi kết nối cổng quản trị thanh toán payOS. Đây là màn hình kiểm thử giao diện lỗi P04."
          onRetry={() => setViewMode('NORMAL')}
        />
      ) : viewMode === 'EMPTY' ? (
        <EmptyState
          title="Chưa có giao dịch thanh toán nào"
          description="Hệ thống chưa ghi nhận lượt quét mã VietQR payOS nào trên bot Telegram."
          actionText="Quay lại dữ liệu mẫu"
          onAction={() => setViewMode('NORMAL')}
        />
      ) : (
        <>
          {/* 4 KPI Cards strictly reflecting payOS VND metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title="Chờ chuyển khoản"
              value={`${summary.pendingCount} đơn`}
              subValue={`Đang chờ quét: ${formatCurrencyVnd(summary.pendingAmountVnd)}`}
              icon={Clock}
              variant="default"
              note="Thời hạn 15 phút / đơn"
            />
            <KpiCard
              title="Đã thanh toán (VND)"
              value={formatCurrencyVnd(summary.totalCollectedVnd)}
              subValue={`${summary.paidCount} giao dịch thành công`}
              icon={CheckCircle2}
              variant="success"
              note="Đã xác thực SHA-256"
            />
            <KpiCard
              title="Hết hạn / Đã hủy"
              value={`${summary.expiredCount + 1} đơn`}
              subValue="Quá hạn 15p hoặc khách hủy"
              icon={XCircle}
              variant="default"
              note="Không phát sinh dòng tiền"
            />
            <KpiCard
              title="Cần đối soát"
              value={`${reconciliationCount} đơn`}
              subValue="Lệch tiền • Chữ ký • Trùng lặp"
              icon={AlertTriangle}
              variant={reconciliationCount > 0 ? 'warning' : 'default'}
              badge={reconciliationCount > 0 ? 'Ưu tiên' : undefined}
              note="Không gọi mua tự động"
            />
          </div>

          {/* Tab Navigation: Tất cả vs Cần đối soát */}
          <div className="flex border-b border-slate-200">
            <button
              type="button"
              onClick={() => {
                setActiveTab('all');
                setCurrentPage(1);
              }}
              className={`pb-3.5 px-4 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'all'
                  ? 'border-brand-500 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Tất cả giao dịch</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                {payments.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('reconciliation');
                setCurrentPage(1);
              }}
              className={`pb-3.5 px-4 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'reconciliation'
                  ? 'border-amber-500 text-amber-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Hộp thư Đối soát (Reconciliation)</span>
              {reconciliationCount > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold border border-amber-200">
                  {reconciliationCount}
                </span>
              )}
            </button>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
            {/* Search Box */}
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Tìm theo mã đơn, Telegram khách, sản phẩm, mã tham chiếu..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand-500 transition-colors"
              />
            </div>

            {/* Filter controls */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as PaymentState | 'ALL');
                  setCurrentPage(1);
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:border-brand-500 transition-colors"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="PENDING_PAYMENT">Chờ chuyển khoản</option>
                <option value="PAID">Đã thanh toán</option>
                <option value="PAYMENT_REVIEW">Cần đối soát</option>
                <option value="EXPIRED">Hết hạn</option>
                <option value="CANCELED">Đã hủy</option>
                <option value="FAILED">Thất bại</option>
              </select>

              {/* Date range filter */}
              <select
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as DateRange)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:border-brand-500 transition-colors"
              >
                <option value="TODAY">Hôm nay (ICT)</option>
                <option value="7DAYS">7 ngày qua</option>
                <option value="30DAYS">30 ngày qua</option>
                <option value="ALL">Tất cả thời gian</option>
              </select>

              {/* Reset filter */}
              {(statusFilter !== 'ALL' || searchQuery || activeTab === 'reconciliation') && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('ALL');
                    setSearchQuery('');
                    setActiveTab('all');
                    setCurrentPage(1);
                  }}
                  className="px-3 py-2 rounded-xl text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  Đặt lại lọc
                </button>
              )}
            </div>
          </div>

          {/* Desktop Table View */}
          <div className="hidden lg:block overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-subtle">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th scope="col" className="px-5 py-3.5">Mã đơn & Tham chiếu</th>
                  <th scope="col" className="px-4 py-3.5">Khách Telegram</th>
                  <th scope="col" className="px-4 py-3.5">Sản phẩm</th>
                  <th scope="col" className="px-4 py-3.5 text-right">Số tiền (VND)</th>
                  <th scope="col" className="px-4 py-3.5">Thời gian & Hạn</th>
                  <th scope="col" className="px-4 py-3.5">Trạng thái</th>
                  <th scope="col" className="px-5 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      Không có giao dịch nào khớp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  paginatedPayments.map((p) => {
                    const isReview = p.status === 'PAYMENT_REVIEW';
                    const isFail = p.status === 'FAILED';

                    return (
                      <tr
                        key={p.id}
                        onClick={() => handleSelectPayment(p)}
                        className={`cursor-pointer transition-colors hover:bg-slate-50/80 ${
                          isReview
                            ? 'bg-amber-50/30'
                            : isFail
                            ? 'bg-rose-50/30'
                            : ''
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <div className="font-mono font-bold text-slate-900">
                            {p.orderCode}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {p.safeTransactionRef}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono font-medium text-slate-800">
                          {p.customerTg}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="font-medium text-slate-800 line-clamp-1 max-w-[220px]">
                            {p.productTitle}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            payOS VietQR • Trong chat bot
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-slate-900 font-mono">
                          {formatCurrencyVnd(p.amountVnd)}
                        </td>
                        <td className="px-4 py-3.5 space-y-0.5">
                          <div className="text-slate-700">
                            {formatShortDateTimeVi(p.createdAt)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Hết hạn: {formatShortDateTimeVi(p.expiresAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <PaymentStatusBadge status={p.status} />
                          {p.reconciliationReason && (
                            <div className="text-[10px] text-amber-800 font-medium mt-1">
                              {p.reconciliationReason === 'UNRESOLVED_STATUS'
                                ? 'Mất kết nối timeout'
                                : p.reconciliationReason === 'AMOUNT_MISMATCH'
                                ? 'Lệch số tiền'
                                : p.reconciliationReason === 'LATE_PAYMENT'
                                ? 'Chuyển muộn'
                                : p.reconciliationReason === 'WEBHOOK_SIGNATURE_MISMATCH'
                                ? 'Sai chữ ký HMAC'
                                : 'Cần kiểm tra'}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectPayment(p);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-brand-50 transition-colors"
                            title="Xem chi tiết thanh toán"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards View */}
          <div className="lg:hidden space-y-3">
            {paginatedPayments.length === 0 ? (
              <div className="p-8 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
                Không có giao dịch nào khớp với bộ lọc.
              </div>
            ) : (
              paginatedPayments.map((p) => {
                const isReview = p.status === 'PAYMENT_REVIEW';
                return (
                  <div
                    key={p.id}
                    onClick={() => handleSelectPayment(p)}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer bg-white space-y-2.5 ${
                      isReview
                        ? 'border-amber-300 ring-1 ring-amber-200/60 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {p.orderCode}
                        </span>
                        <p className="text-[11px] font-mono text-slate-400">
                          {p.safeTransactionRef}
                        </p>
                      </div>
                      <PaymentStatusBadge status={p.status} />
                    </div>

                    <div className="text-xs">
                      <div className="font-medium text-slate-800 line-clamp-1">
                        {p.productTitle}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 mt-1 border-t border-slate-100">
                        <span className="font-mono">{p.customerTg}</span>
                        <span className="font-mono font-bold text-slate-900">
                          {formatCurrencyVnd(p.amountVnd)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[10px] text-slate-400 border-t border-slate-50">
                      <span>Tạo: {formatShortDateTimeVi(p.createdAt)}</span>
                      <span>Hết hạn: {formatShortDateTimeVi(p.expiresAt)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle text-xs">
              <span className="text-slate-500">
                Trang {currentPage} / {totalPages} ({filteredPayments.length} giao dịch)
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 transition-colors"
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 transition-colors"
                >
                  Sau
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Payment Detail Drawer */}
      <PaymentDetailDrawer
        payment={selectedPayment}
        isOpen={isDrawerOpen}
        onClose={() => {
          setIsDrawerOpen(false);
          setSelectedPayment(null);
        }}
        onSimulateReconcileDemo={handleSimulateReconcileDemo}
      />
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <AdminShell
      title="Thanh toán payOS VietQR"
      subtitle="Theo dõi giao dịch quét mã QR trong bot Telegram, chữ ký số Webhook & đối soát"
    >
      <Suspense
        fallback={
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <LoadingSkeletonCard />
              <LoadingSkeletonCard />
              <LoadingSkeletonCard />
              <LoadingSkeletonCard />
            </div>
            <LoadingSkeletonTable rows={6} />
          </div>
        }
      >
        <PaymentsContent />
      </Suspense>
    </AdminShell>
  );
}

