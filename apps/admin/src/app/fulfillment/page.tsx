'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Package,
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
  Send,
  HelpCircle,
  Truck,
  RotateCcw,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { KpiCard } from '@/components/KpiCard';
import {
  PurchaseStatusBadge,
  DeliveryStatusBadge,
  ComplianceBadge,
} from '@/components/StatusBadge';
import { FulfillmentDetailDrawer } from '@/components/FulfillmentDetailDrawer';
import { LoadingSkeletonCard, LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import {
  INITIAL_FULFILLMENT_ROWS,
  INITIAL_FULFILLMENT_SUMMARY,
  INITIAL_FULFILLMENT_HEALTH,
} from '@/lib/mock-dashboard';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatShortDateTimeVi,
  COMPLIANCE_STATUS_META,
} from '@/lib/formatters';
import { FulfillmentUiRow, PurchaseUiState, DeliveryUiState } from '@/types/dashboard-view';
import { useAdminAuth } from '@/lib/auth-context';
import { getAdminDataProvider } from '@/lib/admin-data-provider';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';
type DateRange = 'TODAY' | '7DAYS' | '30DAYS' | 'ALL';

function FulfillmentContent() {
  const { dataMode, token } = useAdminAuth();
  const dataProvider = getAdminDataProvider(dataMode, token);
  const searchParams = useSearchParams();
  const orderParam = searchParams.get('order');

  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [rows, setRows] = useState<FulfillmentUiRow[]>(INITIAL_FULFILLMENT_ROWS);
  const [summary, setSummary] = useState(INITIAL_FULFILLMENT_SUMMARY);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateRange, setDateRange] = useState<DateRange>('TODAY');
  const [searchQuery, setSearchQuery] = useState(orderParam || '');
  const [selectedRow, setSelectedRow] = useState<FulfillmentUiRow | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  // Real backend integration in LOCAL_REAL_READ mode
  useEffect(() => {
    let isMounted = true;
    if (dataMode === 'LOCAL_REAL_READ') {
      Promise.allSettled([
        dataProvider.getFulfillments({ page: currentPage, limit: pageSize }),
        dataProvider.getFulfillmentMetrics(),
      ]).then(([fRes, mRes]) => {
        if (!isMounted) return;
        if (fRes.status === 'fulfilled') {
          const mapped: FulfillmentUiRow[] = fRes.value.items.map((i) => ({
            id: i.orderId,
            orderId: i.orderId,
            publicCode: i.publicCode,
            productTitle: i.productTitle,
            customerTg: 'Khách hàng',
            quantity: i.quantity,
            amountVnd: 0,
            paymentState: i.paymentStatus,
            purchaseState: (i.purchaseStatus === 'PURCHASE_FAILED'
              ? 'PURCHASE_FAILED'
              : i.purchaseStatus === 'RECONCILING'
              ? 'RECONCILING'
              : i.purchaseStatus === 'PURCHASING'
              ? 'PURCHASING'
              : i.purchaseStatus === 'QUEUED'
              ? 'QUEUED'
              : 'CONFIRMED') as PurchaseUiState,
            deliveryState: (i.purchaseStatus === 'DELIVERED'
              ? 'DELIVERED'
              : i.purchaseStatus === 'DELIVERY_FAILED'
              ? 'DELIVERY_FAILED'
              : i.purchaseStatus === 'DELIVERY_UNCERTAIN'
              ? 'DELIVERY_UNCERTAIN'
              : i.purchaseStatus === 'DELIVERING'
              ? 'DELIVERING'
              : 'NOT_STARTED') as DeliveryUiState,
            mode: 'TEST',
            needsAttention: i.needsAttention,
            safeReasonCode: i.safeReasonCode,
            supplierRef: i.supplierOrderRefRedacted,
            attempts: i.purchaseAttemptCount,
            createdAt: i.createdAt,
            updatedAt: i.updatedAt,
            timeline: [],
          }));
          setRows(mapped);
          if (mapped.length === 0) setViewMode('EMPTY');
        }
        if (mRes.status === 'fulfilled') {
          setSummary({
            queuedCount: 0,
            purchasingCount: 0,
            deliveredCount: mRes.value.deliveredCount,
            attentionCount: mRes.value.reviewCount,
            totalProcessedCount: mRes.value.purchasedCount,
          });
        }
      });
    }
    return () => {
      isMounted = false;
    };
  }, [dataMode, dataProvider, currentPage, pageSize]);

  // Auto focus if orderParam is present
  useEffect(() => {
    if (orderParam) {
      const found = rows.find(
        (r) => r.publicCode.toLowerCase() === orderParam.toLowerCase() || r.orderId === orderParam
      );
      if (found) {
        setSelectedRow(found);
        setIsDrawerOpen(true);
      }
    }
  }, [orderParam, rows]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      // Status filter tab
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'QUEUED' && r.purchaseState !== 'QUEUED') return false;
        if (statusFilter === 'PURCHASING' && r.purchaseState !== 'PURCHASING') return false;
        if (statusFilter === 'DELIVERING' && r.deliveryState !== 'DELIVERING' && r.deliveryState !== 'READY') return false;
        if (statusFilter === 'DELIVERED' && r.deliveryState !== 'DELIVERED') return false;
        if (statusFilter === 'ATTENTION') {
          const isAtt =
            r.needsAttention ||
            r.purchaseState === 'RECONCILING' ||
            r.purchaseState === 'PURCHASE_FAILED' ||
            r.deliveryState === 'DELIVERY_FAILED' ||
            r.deliveryState === 'DELIVERY_UNCERTAIN';
          if (!isAtt) return false;
        }
        if (statusFilter === 'DELIVERY_FAILED') {
          if (r.deliveryState !== 'DELIVERY_FAILED' && r.deliveryState !== 'DELIVERY_UNCERTAIN') return false;
        }
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesCode = r.publicCode.toLowerCase().includes(q);
        const matchesProduct = r.productTitle.toLowerCase().includes(q);
        const matchesTg = r.customerTg.toLowerCase().includes(q);
        const matchesRef = r.supplierRef ? r.supplierRef.toLowerCase().includes(q) : false;
        if (!matchesCode && !matchesProduct && !matchesTg && !matchesRef) return false;
      }

      return true;
    });
  }, [rows, statusFilter, searchQuery]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, currentPage, pageSize]);

  const handleSelectRow = (row: FulfillmentUiRow) => {
    setSelectedRow(row);
    setIsDrawerOpen(true);
  };

  const handleSimulateRetryDeliveryDemo = (id: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              deliveryState: 'DELIVERED',
              needsAttention: false,
              deliveredAt: new Date().toISOString(),
              timeline: [
                ...r.timeline,
                {
                  step: 'Quản trị viên đã gửi lại tin nhắn bot thành công (Demo)',
                  time: 'Vừa xong',
                  status: 'completed',
                  note: 'Chuyển sang DELIVERED. Chỉ gửi tin, không mua lại từ SumiStore.',
                },
              ],
            }
          : r
      )
    );
    if (selectedRow && selectedRow.id === id) {
      setSelectedRow((prev) =>
        prev
          ? {
              ...prev,
              deliveryState: 'DELIVERED',
              needsAttention: false,
              deliveredAt: new Date().toISOString(),
            }
          : null
      );
    }
  };

  const handleSimulateResolveReconcileDemo = (id: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              purchaseState: 'CONFIRMED',
              deliveryState: 'DELIVERED',
              needsAttention: false,
              safeReasonCode: null,
              deliveredAt: new Date().toISOString(),
              timeline: [
                ...r.timeline,
                {
                  step: 'Đối soát xác nhận SumiStore đã xuất key (Demo)',
                  time: 'Vừa xong',
                  status: 'completed',
                  note: 'Chuyển trạng thái sang CONFIRMED & DELIVERED.',
                },
              ],
            }
          : r
      )
    );
    if (selectedRow && selectedRow.id === id) {
      setSelectedRow((prev) =>
        prev
          ? {
              ...prev,
              purchaseState: 'CONFIRMED',
              deliveryState: 'DELIVERED',
              needsAttention: false,
              safeReasonCode: null,
            }
          : null
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Demo State Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Sparkles className="w-4 h-4 text-brand-600" />
          <span className="font-semibold text-slate-800">Bộ giả lập Vận hành P05:</span>
          <span className="text-slate-400 hidden sm:inline">
            (Kiểm thử các kịch bản mua hàng & giao tin nhắn)
          </span>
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
            Dữ liệu mẫu ({rows.length})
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
          title="Không thể tải dữ liệu vận hành đơn hàng"
          message="Lỗi kết nối cơ sở dữ liệu hàng đợi worker_jobs hoặc máy chủ đối soát. Đây là giao diện giả lập lỗi P05."
          onRetry={() => setViewMode('NORMAL')}
        />
      ) : viewMode === 'EMPTY' ? (
        <EmptyState
          title="Chưa có đơn hàng nào cần xử lý"
          description="Hiện tại không có đơn hàng nào đang chờ mua hoặc đang giao trong hàng đợi."
          actionText="Nạp lại dữ liệu mẫu"
          onAction={() => setViewMode('NORMAL')}
        />
      ) : (
        <>
          {/* 4 Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title="Chờ mua (Queued)"
              value={`${summary.queuedCount} đơn`}
              subValue="Đã thanh toán TEST, chờ worker nhận"
              icon={Clock}
              variant="default"
              note="Xếp hàng PostgreSQL worker_jobs"
            />
            <KpiCard
              title="Đang mua (Purchasing)"
              value={`${summary.purchasingCount} đơn`}
              subValue="Worker đang gọi SumiStore API"
              icon={RefreshCw}
              variant="default"
              note="Khóa lease job chống trùng"
            />
            <KpiCard
              title="Đã giao (Delivered)"
              value={`${summary.deliveredCount} đơn`}
              subValue="Đã mua & bot đã gửi tin thành công"
              icon={CheckCircle2}
              variant="success"
              note="Không tính đơn mới chỉ mua xong"
            />
            <KpiCard
              title="Cần xử lý / Đối soát"
              value={`${summary.attentionCount} đơn`}
              subValue="Timeout đối tác • Lỗi gửi bot • Hết hàng"
              icon={AlertTriangle}
              variant={summary.attentionCount > 0 ? 'warning' : 'default'}
              badge={summary.attentionCount > 0 ? 'Cần can thiệp' : undefined}
              note="Không tự ý mua lại"
            />
          </div>

          {/* Operational Policy & Safety Banner */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800 uppercase tracking-wider">
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-brand-600" />
                Nguyên tắc vận hành & An toàn dữ liệu P05 (Architecture Invariants)
              </span>
              <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-200">
                Worker TEST-ONLY
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              <strong>Phân định rạch ròi 2 trạng thái:</strong> Trạng thái mua hàng từ nhà cung cấp (<code>purchaseState</code>) và Trạng thái gửi tin nhắn bot (<code>deliveryState</code>) là 2 tiến trình độc lập, tuyệt đối không gộp chung thành một chữ &quot;Thành công&quot; mơ hồ. Khi đơn gặp sự cố mạng (<code>RECONCILING</code>), hệ thống cấm retry mua tự động để ngăn ngừa trừ tiền kép.
            </p>
          </div>

          {/* Filter Pills and Search Bar */}
          <div className="flex flex-col gap-3 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              {/* Search box */}
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Tìm theo mã đơn, sản phẩm, Telegram khách, mã SumiStore..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand-500 transition-colors"
                />
              </div>

              {/* Date filter & Reset */}
              <div className="flex items-center gap-2">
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

                {(statusFilter !== 'ALL' || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('ALL');
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    className="px-3 py-2 rounded-xl text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  >
                    Đặt lại lọc
                  </button>
                )}
              </div>
            </div>

            {/* Filter Pills Row */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 scrollbar-none text-xs">
              {[
                { key: 'ALL', label: 'Tất cả' },
                { key: 'QUEUED', label: 'Chờ mua' },
                { key: 'PURCHASING', label: 'Đang mua' },
                { key: 'DELIVERING', label: 'Đang giao' },
                { key: 'DELIVERED', label: 'Đã giao' },
                { key: 'ATTENTION', label: 'Cần đối soát / xử lý', badge: summary.attentionCount },
                { key: 'DELIVERY_FAILED', label: 'Lỗi gửi tin bot' },
              ].map((pill) => {
                const isActive = statusFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(pill.key);
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-xl font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
                      isActive
                        ? 'bg-brand-500 text-white font-semibold shadow-xs'
                        : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    <span>{pill.label}</span>
                    {pill.badge !== undefined && pill.badge > 0 && (
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                          isActive
                            ? 'bg-white text-brand-700'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {pill.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop Table View */}
          <div className="hidden lg:block overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-subtle">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th scope="col" className="px-5 py-3.5">Mã đơn & Sản phẩm</th>
                  <th scope="col" className="px-4 py-3.5">Khách Telegram</th>
                  <th scope="col" className="px-4 py-3.5 text-center">SL</th>
                  <th scope="col" className="px-4 py-3.5">Thanh toán</th>
                  <th scope="col" className="px-4 py-3.5">Mua SumiStore</th>
                  <th scope="col" className="px-4 py-3.5">Giao Telegram</th>
                  <th scope="col" className="px-4 py-3.5">Cập nhật (ICT)</th>
                  <th scope="col" className="px-5 py-3.5 text-right">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      Không có đơn hàng nào khớp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((r) => {
                    const isAtt = r.needsAttention;
                    return (
                      <tr
                        key={r.id}
                        onClick={() => handleSelectRow(r)}
                        className={`cursor-pointer transition-colors hover:bg-slate-50/80 ${
                          isAtt ? 'bg-amber-50/30' : ''
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <div className="font-mono font-bold text-slate-900">
                            {r.publicCode}
                          </div>
                          <div className="font-medium text-slate-800 line-clamp-1 max-w-[240px] mt-0.5">
                            {r.productTitle}
                          </div>
                          {r.supplierRef && (
                            <div className="text-[10px] font-mono text-slate-400">
                              Ref: {r.supplierRef}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-medium text-slate-800">
                          {r.customerTg}
                        </td>
                        <td className="px-4 py-3.5 text-center font-medium text-slate-600">
                          {r.quantity}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="font-mono text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            {r.paymentState}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <PurchaseStatusBadge status={r.purchaseState} />
                          {r.purchaseState === 'RECONCILING' && (
                            <div className="text-[10px] text-amber-800 font-bold mt-1">
                              Timeout — Cấm retry
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <DeliveryStatusBadge status={r.deliveryState} />
                          {r.deliveryState === 'DELIVERY_FAILED' && (
                            <div className="text-[10px] text-rose-700 font-bold mt-1">
                              Chặn bot — Chỉ retry giao
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 space-y-0.5 text-slate-500 font-mono text-[11px]">
                          <div>{formatShortDateTimeVi(r.updatedAt)}</div>
                          <div className="text-[10px] text-slate-400">
                            Tạo: {formatShortDateTimeVi(r.createdAt)}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectRow(r);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-brand-50 transition-colors"
                            title="Xem chi tiết vận hành"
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
            {paginatedRows.length === 0 ? (
              <div className="p-8 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
                Không có đơn hàng nào khớp với bộ lọc.
              </div>
            ) : (
              paginatedRows.map((r) => {
                const isAtt = r.needsAttention;
                return (
                  <div
                    key={r.id}
                    onClick={() => handleSelectRow(r)}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer bg-white space-y-3 ${
                      isAtt
                        ? 'border-amber-300 ring-1 ring-amber-200/60 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {r.publicCode}
                      </span>
                      <span className="font-mono text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 font-medium">
                        {r.paymentState}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 line-clamp-1">
                        {r.productTitle}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Khách: <span className="font-mono font-medium text-slate-800">{r.customerTg}</span> • SL: {r.quantity}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-[11px] text-slate-400 block mb-1">Mua SumiStore:</span>
                        <PurchaseStatusBadge status={r.purchaseState} />
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block mb-1">Giao Telegram:</span>
                        <DeliveryStatusBadge status={r.deliveryState} />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[10px] text-slate-400 border-t border-slate-50">
                      <span>Cập nhật: {formatShortDateTimeVi(r.updatedAt)}</span>
                      {r.supplierRef && <span className="font-mono">{r.supplierRef}</span>}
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
                Trang {currentPage} / {totalPages} ({filteredRows.length} đơn hàng)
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

      {/* Fulfillment Detail Drawer */}
      <FulfillmentDetailDrawer
        fulfillment={selectedRow}
        isOpen={isDrawerOpen}
        onClose={() => {
          setIsDrawerOpen(false);
          setSelectedRow(null);
        }}
        onSimulateRetryDeliveryDemo={handleSimulateRetryDeliveryDemo}
        onSimulateResolveReconcileDemo={handleSimulateResolveReconcileDemo}
      />
    </div>
  );
}

export default function FulfillmentPage() {
  return (
    <AdminShell
      title="Vận hành Mua & Giao hàng"
      subtitle="Theo dõi quá trình worker mua hàng từ SumiStore, mã hóa lưu trữ và gửi tin nhắn bot Telegram"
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
        <FulfillmentContent />
      </Suspense>
    </AdminShell>
  );
}

