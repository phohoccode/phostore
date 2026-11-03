'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  TrendingUp,
  ShoppingCart,
  AlertCircle,
  Bot,
  Wallet,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  Clock,
  ArrowRight,
  Sparkles,
  Package,
  Layers,
  AlertTriangle,
  CreditCard,
  AlertOctagon,
  ShieldAlert,
  QrCode,
  Truck,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { KpiCard } from '@/components/KpiCard';
import { OrdersTable } from '@/components/OrdersTable';
import { RevenueChart } from '@/components/RevenueChart';
import { BotHealthBadge } from '@/components/StatusBadge';
import { LoadingSkeletonCard, LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer';
import {
  INITIAL_OVERVIEW,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_WALLET,
  REVENUE_CHART_DATA,
} from '@/lib/mock-dashboard';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatRelativeTimeVi,
  formatShortDateTimeVi,
} from '@/lib/formatters';
import { AdminOrder } from '@/types/dashboard-view';
import { useAdminAuth } from '@/lib/auth-context';
import { getAdminDataProvider } from '@/lib/admin-data-provider';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';

export default function DashboardOverviewPage() {
  const { dataMode, token } = useAdminAuth();
  const dataProvider = getAdminDataProvider(dataMode, token);

  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [overview, setOverview] = useState(INITIAL_OVERVIEW);
  const [orders, setOrders] = useState<AdminOrder[]>(INITIAL_ORDERS);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Load real overview metrics when in live read mode
  React.useEffect(() => {
    let isMounted = true;
    if (dataMode === 'LOCAL_REAL_READ') {
      dataProvider.getOverview().then((res) => {
        if (!isMounted) return;
        setOverview(res);
      }).catch(() => {
        // keep fallback or error
      });
    }
    return () => {
      isMounted = false;
    };
  }, [dataMode, dataProvider]);

  // Attention orders (reconciling, failed, refund pending)
  const attentionOrders = orders.filter(
    (o) =>
      o.status === 'RECONCILING' ||
      o.status === 'PURCHASE_FAILED' ||
      o.status === 'DELIVERY_FAILED' ||
      o.status === 'REFUND_PENDING'
  );

  const handleSelectOrder = (order: AdminOrder) => {
    setSelectedOrder(order);
    setDrawerOpen(true);
  };

  const handleStatusChangeDemo = (orderId: string, newStatus: AdminOrder['status']) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    if (selectedOrder && selectedOrder.id === orderId) {
      setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
    }
  };

  return (
    <AdminShell
      title="Tổng quan hệ thống"
      subtitle="Bảng điều khiển kinh doanh & giám sát bot bán hàng tự động"
      orders={orders}
    >
      <div className="space-y-6">
        {/* Top Demo State Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Sparkles className="w-4 h-4 text-brand-600" />
            <span className="font-semibold text-slate-800">Bộ giả lập trạng thái UI:</span>
            <span className="text-slate-400 hidden sm:inline">(Kiểm thử giao diện P01 & P02)</span>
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

        {/* View Mode Switching */}
        {viewMode === 'LOADING' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <LoadingSkeletonCard />
              <LoadingSkeletonCard />
              <LoadingSkeletonCard />
              <LoadingSkeletonCard />
            </div>
            <LoadingSkeletonTable rows={4} />
          </div>
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Lỗi tải dữ liệu tổng quan"
            message="Không thể kết nối đến máy chủ quản trị. Đây là giao diện giả lập trạng thái lỗi để kiểm thử UI."
            onRetry={() => setViewMode('NORMAL')}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa có dữ liệu giao dịch"
            description="Hệ thống bot vừa được khởi tạo và chưa có đơn hàng nào phát sinh hôm nay."
            actionText="Trở về chế độ dữ liệu mẫu"
            onAction={() => setViewMode('NORMAL')}
          />
        ) : (
          <>
            {/* 4 Main KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Doanh thu hôm nay"
                value={formatCurrencyVnd(overview.revenueVnd)}
                subValue="Đã thanh toán VietQR"
                icon={DollarSign}
                variant="success"
                note="Cập nhật 20:15"
              />
              <KpiCard
                title="Lợi nhuận gộp"
                value={formatCurrencyVnd(overview.grossProfitVnd)}
                subValue={`Giá vốn: ${formatCurrencyVnd(overview.supplierCostVnd)}`}
                icon={TrendingUp}
                variant="info"
                note="Tỷ suất ~31.1%"
              />
              <KpiCard
                title="Đơn hôm nay"
                value={`${overview.ordersToday} đơn`}
                subValue={`${overview.deliveredOrdersToday} đã giao • ${overview.paidOrdersToday} đã trả tiền`}
                icon={ShoppingCart}
                variant="default"
              />
              <KpiCard
                title="Đơn cần xử lý"
                value={`${overview.attentionOrders} đơn`}
                subValue="1 đối soát • 2 lỗi/chờ hoàn"
                icon={AlertCircle}
                variant={overview.attentionOrders > 0 ? 'warning' : 'default'}
                badge={overview.attentionOrders > 0 ? 'Cần đối soát' : undefined}
                note="Ưu tiên xử lý ngay"
              />
            </div>

            {/* P02 System Status & Catalog Sync Row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Bot Health Status */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Trạng thái Telegram Bot</span>
                    <div className="text-sm font-bold text-slate-800 flex items-center gap-2 mt-0.5">
                      <span>Đang hoạt động (Demo)</span>
                    </div>
                  </div>
                </div>
                <BotHealthBadge status={overview.botHealth} />
              </div>

              {/* SumiStore Supplier Wallet status (P02 enhanced) */}
              <div className="p-4 rounded-2xl bg-white border border-amber-200/90 ring-1 ring-amber-100 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Ví SumiStore (Nhập hàng)</span>
                    <div className="text-sm font-bold text-amber-950 mt-0.5">
                      {formatCurrencyVnd(overview.supplierBalanceVnd)}
                    </div>
                  </div>
                </div>
                <Link
                  href="/wallet"
                  className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 hover:bg-amber-200/70 transition-colors"
                >
                  Sắp hết tiền
                </Link>
              </div>

              {/* Product Catalog Sync Status (P02 enhanced) */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-50 text-slate-600 flex items-center justify-center border border-slate-100">
                    <RefreshCw className="w-5 h-5 text-brand-600" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Đồng bộ kho đối tác</span>
                    <div className="text-sm font-bold text-slate-800 mt-0.5 flex items-center gap-1.5">
                      <span>7 đang bán / 10 kho</span>
                      {overview.catalogAttentionCount && overview.catalogAttentionCount > 0 ? (
                        <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.2 rounded">
                          {overview.catalogAttentionCount} cần xem
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <Link
                  href="/products"
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline inline-flex items-center gap-0.5"
                >
                  Quản lý <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* P02 Low Balance Banner if below threshold */}
            {overview.supplierBalanceVnd && overview.supplierBalanceVnd < 500000 && (
              <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-900">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">
                      Cảnh báo quỹ nhập hàng SumiStore: Số dư hiện tại ({formatCurrencyVnd(overview.supplierBalanceVnd)}) dưới mức an toàn!
                    </span>
                    <p className="text-amber-800 text-[11px] mt-0.5">
                      Cần nạp bổ sung vào cổng đối tác SumiStore để tránh gián đoạn các đơn mua tự động tiếp theo.
                    </p>
                  </div>
                </div>
                <Link
                  href="/wallet"
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shrink-0 shadow-xs transition-colors"
                >
                  Chi tiết ví
                </Link>
              </div>
            )}

            {/* P04 Payment Connector, Webhook & Reconciliation Widget Row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Payment Connector Status */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center border border-amber-200">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Cổng payOS VietQR (Bot)</span>
                    <div className="text-sm font-bold text-slate-800 mt-0.5 flex items-center gap-1.5">
                      <span>Sandbox (Test-Only)</span>
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                  Chưa Live
                </span>
              </div>

              {/* Webhook Status */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Webhook payOS</span>
                    <div className="text-sm font-bold text-slate-800 mt-0.5">
                      HMAC SHA-256 Sẵn sàng
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Đã kết nối
                </span>
              </div>

              {/* Payment Review Count */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center border border-rose-200">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Đối soát thanh toán</span>
                    <div className="text-sm font-bold text-slate-800 mt-0.5 flex items-center gap-1.5">
                      <span>3 đơn cần duyệt</span>
                    </div>
                  </div>
                </div>
                <Link
                  href="/payments?tab=reconciliation"
                  className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 transition-colors"
                >
                  Xử lý ngay
                </Link>
              </div>
            </div>

            {/* P05 Fulfillment & Delivery Operations Row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Worker Mode Status */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-50 text-slate-700 flex items-center justify-center border border-slate-200">
                    <Truck className="w-5 h-5 text-brand-600" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Worker Mua & Giao (P05)</span>
                    <div className="text-sm font-bold text-slate-800 mt-0.5 flex items-center gap-1.5">
                      <span>Mô phỏng TEST-ONLY</span>
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300">
                  Khóa Mua Live
                </span>
              </div>

              {/* Delivery Overview */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Giao key qua bot Telegram</span>
                    <div className="text-sm font-bold text-slate-800 mt-0.5">
                      4 đã giao • 2 chờ mua
                    </div>
                  </div>
                </div>
                <Link
                  href="/fulfillment"
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700 hover:underline inline-flex items-center gap-0.5"
                >
                  Xem hàng đợi <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {/* Fulfillment Incidents / Attention */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200">
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Đối soát vận hành (P05)</span>
                    <div className="text-sm font-bold text-slate-800 mt-0.5 flex items-center gap-1.5">
                      <span>3 đơn cần xử lý</span>
                    </div>
                  </div>
                </div>
                <Link
                  href="/fulfillment"
                  className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 transition-colors"
                >
                  Xử lý vận hành
                </Link>
              </div>
            </div>

            {/* P04 Platform Compliance Blocked Warning Callout */}
            <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-950">
              <div className="flex items-start gap-2.5">
                <AlertOctagon className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">
                    Cảnh báo tuân thủ (PLATFORM_COMPLIANCE_BLOCKED): Quy định Telegram Stars đối với hàng số
                  </span>
                  <p className="text-amber-900 text-[11px] mt-0.5 leading-relaxed">
                    Telegram quy định các bot bán nội dung số bắt buộc sử dụng Stars (XTR). Luồng quét mã VietQR payOS trực tiếp trong chat bot hiện đang ở mức <strong>Test-only / Sandbox</strong>; chưa đạt chuẩn tuân thủ để go-live thương mại chính thức.
                  </p>
                </div>
              </div>
              <Link
                href="/payments"
                className="px-3.5 py-1.5 rounded-xl bg-amber-200/80 hover:bg-amber-300 text-amber-950 font-bold text-xs shrink-0 border border-amber-300 shadow-xs transition-colors"
              >
                Trang Thanh toán
              </Link>
            </div>

            {/* Revenue & Profit Trends Chart */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/90 shadow-subtle space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Diễn biến Doanh thu & Lợi nhuận hôm nay
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Dữ liệu tích luỹ theo từng khung giờ trong ngày (Minh hoạ demo)
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-medium">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-brand-500" />
                    Doanh thu
                  </span>
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                    Lợi nhuận gộp
                  </span>
                </div>
              </div>

              {dataMode === 'DEMO' ? (
                <RevenueChart data={REVENUE_CHART_DATA} />
              ) : (
                <div className="py-10 px-4 rounded-xl bg-slate-50 border border-slate-200/80 text-center space-y-2">
                  <Clock className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700">Chưa đủ dữ liệu biểu đồ thời gian thực</p>
                  <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                    Chế độ Live Read API phản ánh các chỉ số tổng hợp thực tế. Doanh thu payOS hiện tại là dữ liệu thử nghiệm Sandbox (TEST), chưa hình thành chuỗi thời gian liên tục.
                  </p>
                </div>
              )}
            </div>

            {/* Urgent / Attention Orders Highlight Section */}
            {attentionOrders.length > 0 && (
              <div className="p-5 rounded-2xl bg-amber-50/70 border border-amber-300 ring-1 ring-amber-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-amber-700" />
                    <h3 className="text-sm font-bold text-amber-950">
                      Đơn hàng cần xử lý gấp ({attentionOrders.length} đơn)
                    </h3>
                  </div>
                  <Link
                    href="/orders?filter=ATTENTION"
                    className="text-xs font-semibold text-amber-900 hover:text-amber-950 inline-flex items-center gap-1"
                  >
                    Xem tất cả <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
                <p className="text-xs text-amber-900/90">
                  Bao gồm các đơn gặp sự cố mạng khi gọi nhà cung cấp SumiStore (RECONCILING), đơn hết hàng cần hoàn tiền, hoặc bot bị khách chặn.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                  {attentionOrders.map((order) => (
                    <div
                      key={order.id}
                      onClick={() => handleSelectOrder(order)}
                      className="p-3.5 rounded-xl bg-white border border-amber-200/90 shadow-xs cursor-pointer hover:border-amber-400 transition-all space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {order.publicCode}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          {order.status === 'RECONCILING' ? 'Cần đối soát' : order.status}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-800 line-clamp-1">
                        {order.productTitle}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                        <span className="truncate max-w-[120px]">{order.customerLabel}</span>
                        <span className="font-bold text-slate-800">{formatCurrencyVnd(order.amountVnd)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Orders List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Đơn hàng gần đây
                  </h3>
                  <p className="text-xs text-slate-400">
                    Bấm vào đơn hàng bất kỳ để mở slide-over chi tiết và mô phỏng luồng xử lý
                  </p>
                </div>
                <Link
                  href="/orders"
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
                >
                  Đến trang Đơn hàng <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <OrdersTable
                orders={orders.slice(0, 6)}
                onSelectOrder={handleSelectOrder}
              />
            </div>
          </>
        )}
      </div>

      {/* Drawer */}
      <OrderDetailDrawer
        order={selectedOrder}
        isOpen={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setSelectedOrder(null);
        }}
        onStatusChangeDemo={handleStatusChangeDemo}
      />
    </AdminShell>
  );
}
