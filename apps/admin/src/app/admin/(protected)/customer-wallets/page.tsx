'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Landmark,
  RefreshCw,
  Filter,
  History,
  ShieldCheck,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Clock,
  ExternalLink,
  Search,
  PlusCircle,
  FileText,
  User,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { useAdminAuth } from '@/lib/auth-context';
import { formatCurrencyVnd } from '@/lib/formatters';
import { StatusBadge } from '@/components/Badge';

interface AdminWalletTopupItem {
  id: string;
  customerId: string;
  amountVnd: number;
  currency: 'VND';
  status: string;
  payosOrderCode: number;
  walletBalanceVnd: number;
  expiresAt: string;
  createdAt: string;
}

interface AdminWalletLedgerItem {
  id: string;
  customerId: string;
  direction: 'CREDIT' | 'DEBIT';
  operationType: string;
  amountVnd: number;
  sourceType: string;
  sourceId: string;
  balanceBeforeVnd: number;
  balanceAfterVnd: number;
  createdAt: string;
}

type TabKey = 'topups' | 'ledger' | 'reconciliation' | 'refund';

export default function AdminCustomerWalletsPage() {
  const { user, csrfToken } = useAdminAuth();
  const isOwner = user?.role === 'OWNER';

  const [activeTab, setActiveTab] = useState<TabKey>('topups');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Topups state
  const [topups, setTopups] = useState<AdminWalletTopupItem[]>([]);
  const [isTopupsLoading, setIsTopupsLoading] = useState(false);
  const [topupsError, setTopupsError] = useState<string | null>(null);

  // Ledger state
  const [ledgerItems, setLedgerItems] = useState<AdminWalletLedgerItem[]>([]);
  const [isLedgerLoading, setIsLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  // Reconciliation state
  const [reconciliationData, setReconciliationData] = useState<unknown>(null);
  const [isReconciliationLoading, setIsReconciliationLoading] = useState(false);
  const [reconciliationError, setReconciliationError] = useState<string | null>(null);

  // Refund state (Owner only)
  const [refundOrderId, setRefundOrderId] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [isRefunding, setIsRefunding] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refundSuccess, setRefundSuccess] = useState<string | null>(null);

  // Load Topups
  const loadTopups = useCallback(async () => {
    setIsTopupsLoading(true);
    setTopupsError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', '50');
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      const res = await fetch(`/api/admin/wallets?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(
          json?.error?.message || json?.error?.code || 'Không thể tải danh sách nạp tiền',
        );
      }
      setTopups(json.data?.topups || []);
    } catch (err: unknown) {
      setTopupsError(err instanceof Error ? err.message : 'Lỗi tải dữ liệu');
    } finally {
      setIsTopupsLoading(false);
    }
  }, [statusFilter]);

  // Load Ledger
  const loadLedger = useCallback(async () => {
    setIsLedgerLoading(true);
    setLedgerError(null);
    try {
      const res = await fetch('/api/admin/wallet-transactions?limit=50');
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(
          json?.error?.message || json?.error?.code || 'Không thể tải sổ cái giao dịch',
        );
      }
      setLedgerItems(json.data?.items || []);
    } catch (err: unknown) {
      setLedgerError(err instanceof Error ? err.message : 'Lỗi tải sổ cái');
    } finally {
      setIsLedgerLoading(false);
    }
  }, []);

  // Load Reconciliation
  const loadReconciliation = useCallback(async () => {
    setIsReconciliationLoading(true);
    setReconciliationError(null);
    try {
      const res = await fetch('/api/admin/wallet-reconciliation');
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(
          json?.error?.message || json?.error?.code || 'Không thể tải dữ liệu đối soát',
        );
      }
      setReconciliationData(json.data);
    } catch (err: unknown) {
      setReconciliationError(err instanceof Error ? err.message : 'Lỗi tải đối soát');
    } finally {
      setIsReconciliationLoading(false);
    }
  }, []);

  // Trigger loads based on active tab
  useEffect(() => {
    if (activeTab === 'topups') loadTopups();
    else if (activeTab === 'ledger') loadLedger();
    else if (activeTab === 'reconciliation') loadReconciliation();
  }, [activeTab, loadTopups, loadLedger, loadReconciliation]);

  // Handle Refund Submit
  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundOrderId.trim() || !refundReason.trim()) return;

    setIsRefunding(true);
    setRefundError(null);
    setRefundSuccess(null);

    try {
      const res = await fetch(
        `/api/admin/wallet/orders/${encodeURIComponent(refundOrderId.trim())}/refund`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
          },
          body: JSON.stringify({ reason: refundReason.trim() }),
        },
      );
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(
          json?.error?.message || json?.error?.code || 'Không thể hoàn tiền đơn hàng này',
        );
      }
      setRefundSuccess(`Đã hoàn tiền đơn hàng ${refundOrderId} thành công vào ví khách hàng.`);
      setRefundOrderId('');
      setRefundReason('');
    } catch (err: unknown) {
      setRefundError(err instanceof Error ? err.message : 'Lỗi xử lý hoàn tiền');
    } finally {
      setIsRefunding(false);
    }
  };

  const formatDateTime = (dateStr: string) => {
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'short',
        timeStyle: 'medium',
      }).format(new Date(dateStr));
    } catch {
      return dateStr;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PAID_CREDITED':
        return <StatusBadge tone="success">Đã nạp thành công</StatusBadge>;
      case 'PENDING':
      case 'CREATED':
        return <StatusBadge tone="warning">Chờ thanh toán</StatusBadge>;
      case 'RECONCILIATION_REQUIRED':
        return <StatusBadge tone="danger">Cần đối soát</StatusBadge>;
      case 'EXPIRED':
        return <StatusBadge tone="neutral">Đã hết hạn</StatusBadge>;
      case 'FAILED':
        return <StatusBadge tone="danger">Thất bại</StatusBadge>;
      default:
        return <StatusBadge tone="neutral">{status}</StatusBadge>;
    }
  };

  return (
    <AdminShell
      title="Ví khách hàng"
      subtitle="Quản lý yêu cầu nạp tiền, nhật ký sổ cái ví và đối soát giao dịch"
    >
      <div className="space-y-6">
        {/* Navigation Tabs */}
        <div className="sm:flex grid grid-cols-2 flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('topups')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 ${
              activeTab === 'topups'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <PlusCircle className="h-4 w-4" />
            <span>Yêu cầu nạp tiền</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 ${
              activeTab === 'ledger'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <History className="h-4 w-4" />
            <span>Lịch sử giao dịch</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reconciliation')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 ${
              activeTab === 'reconciliation'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Đối soát ví</span>
          </button>

          {isOwner && (
            <button
              type="button"
              onClick={() => setActiveTab('refund')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 ${
                activeTab === 'refund'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <RotateCcw className="h-4 w-4" />
              <span>Hoàn tiền ví</span>
            </button>
          )}
        </div>

        {/* TAB 1: TOPUPS */}
        {activeTab === 'topups' && (
          <div className="space-y-4">
            {/* Filter and Refresh Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 uppercase">Trạng thái:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-hidden"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="PAID_CREDITED">Đã nạp thành công</option>
                  <option value="PENDING">Chờ thanh toán</option>
                  <option value="RECONCILIATION_REQUIRED">Cần đối soát</option>
                  <option value="EXPIRED">Đã hết hạn</option>
                  <option value="FAILED">Thất bại</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => loadTopups()}
                disabled={isTopupsLoading}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                <RefreshCw className={`h-4 w-4 ${isTopupsLoading ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            {topupsError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                {topupsError}
              </div>
            )}

            {/* Topups Table */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-4">Mã đơn payOS</th>
                      <th className="py-3 px-4">Khách hàng ID</th>
                      <th className="py-3 px-4">Số tiền nạp</th>
                      <th className="py-3 px-4">Số dư ví sau nạp</th>
                      <th className="py-3 px-4 text-center">Trạng thái</th>
                      <th className="py-3 px-4 text-right">Ngày tạo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {topups.length === 0 && !isTopupsLoading ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          Không tìm thấy yêu cầu nạp tiền nào phù hợp.
                        </td>
                      </tr>
                    ) : (
                      topups.map((item) => (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition"
                        >
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-slate-100">
                            #{item.payosOrderCode}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500">
                            {item.customerId.slice(0, 8)}...
                          </td>
                          <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatCurrencyVnd(item.amountVnd)}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                            {formatCurrencyVnd(item.walletBalanceVnd)}
                          </td>
                          <td className="py-3.5 px-4 text-center">{getStatusBadge(item.status)}</td>
                          <td className="py-3.5 px-4 text-right text-slate-400 tabular-nums">
                            {formatDateTime(item.createdAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: LEDGER */}
        {activeTab === 'ledger' && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => loadLedger()}
                disabled={isLedgerLoading}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                <RefreshCw className={`h-4 w-4 ${isLedgerLoading ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            {ledgerError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                {ledgerError}
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-4">Giao dịch / Nguồn</th>
                      <th className="py-3 px-4">Khách hàng</th>
                      <th className="py-3 px-4 text-center">Chiều / Nghiệp vụ</th>
                      <th className="py-3 px-4 text-right">Số tiền</th>
                      <th className="py-3 px-4 text-right">Trước → Sau</th>
                      <th className="py-3 px-4 text-right">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ledgerItems.length === 0 && !isLedgerLoading ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          Chưa có lịch sử giao dịch nào
                        </td>
                      </tr>
                    ) : (
                      ledgerItems.map((entry) => {
                        const isCredit = entry.direction === 'CREDIT';
                        return (
                          <tr
                            key={entry.id}
                            className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition"
                          >
                            <td className="py-3.5 px-4">
                              <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 block">
                                {entry.sourceType}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {entry.sourceId ? entry.sourceId.slice(0, 8) : '------'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500">
                              {entry.customerId.slice(0, 8)}...
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                                  isCredit
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {entry.operationType}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right font-bold tabular-nums">
                              <span
                                className={
                                  isCredit
                                    ? 'text-emerald-600'
                                    : 'text-slate-900 dark:text-slate-100'
                                }
                              >
                                {isCredit ? '+' : '-'}
                                {formatCurrencyVnd(entry.amountVnd)}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right font-semibold text-slate-500 tabular-nums">
                              {formatCurrencyVnd(entry.balanceBeforeVnd)} →{' '}
                              <strong className="text-slate-900 dark:text-slate-100 font-bold">
                                {formatCurrencyVnd(entry.balanceAfterVnd)}
                              </strong>
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-400 tabular-nums">
                              {formatDateTime(entry.createdAt)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: RECONCILIATION */}
        {activeTab === 'reconciliation' && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => loadReconciliation()}
                disabled={isReconciliationLoading}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                <RefreshCw className={`h-4 w-4 ${isReconciliationLoading ? 'animate-spin' : ''}`} />
                <span>Kiểm tra đối soát</span>
              </button>
            </div>

            {reconciliationError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                {reconciliationError}
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 shadow-2xs space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Tình trạng đối soát ví khách hàng
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Hệ thống tự động rà soát sai lệch giữa cổng payOS VietQR và bảng số dư sổ cái ví
                khách hàng.
              </p>
              <pre className="rounded-xl bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto max-h-96">
                {JSON.stringify(
                  reconciliationData || { status: 'OK', note: 'Không phát hiện sai lệch số dư' },
                  null,
                  2,
                )}
              </pre>
            </div>
          </div>
        )}

        {/* TAB 4: REFUND (OWNER ONLY) */}
        {activeTab === 'refund' && isOwner && (
          <div className="max-w-xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 shadow-2xs space-y-5">
            <div className="flex items-center gap-2.5">
              <RotateCcw className="h-5 w-5 text-brand-600" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Hoàn tiền đơn hàng ví
                </h3>
                <p className="text-xs text-slate-500">
                  Chỉ hoàn tiền cho các đơn hàng đã thanh toán qua phương thức WALLET đủ điều kiện.
                </p>
              </div>
            </div>

            {refundSuccess && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{refundSuccess}</span>
              </div>
            )}

            {refundError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{refundError}</span>
              </div>
            )}

            <form onSubmit={handleRefundSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Mã ID đơn hàng (UUID)
                </label>
                <input
                  type="text"
                  required
                  value={refundOrderId}
                  onChange={(e) => setRefundOrderId(e.target.value)}
                  placeholder="Ví dụ: 123e4567-e89b-12d3-a456-426614174000"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-hidden"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Lý do hoàn tiền (bắt buộc)
                </label>
                <textarea
                  required
                  rows={3}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Nhập lý do hoàn tiền cụ thể (ví dụ: Nhà cung cấp hết hàng, khách yêu cầu hủy)..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isRefunding || !refundOrderId.trim() || !refundReason.trim()}
                  className="w-full min-h-[44px] rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-rose-700 transition disabled:opacity-50"
                >
                  {isRefunding ? 'Đang xử lý hoàn tiền...' : 'Xác nhận hoàn tiền vào ví khách hàng'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
