'use client';

import React, { useState } from 'react';
import {
  Users,
  Search,
  UserCheck,
  ShoppingBag,
  Clock,
  Sparkles,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { INITIAL_CUSTOMERS } from '@/lib/mock-dashboard';
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminCustomer } from '@/types/dashboard-view';
import { useAdminAuth } from '@/lib/auth-context';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';

export default function CustomersPage() {
  const { dataMode } = useAdminAuth();
  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [customers, setCustomers] = useState<AdminCustomer[]>(INITIAL_CUSTOMERS);
  const [search, setSearch] = useState('');

  const filteredCustomers = customers.filter(
    (c) =>
      !search.trim() ||
      c.customerLabel.toLowerCase().includes(search.toLowerCase()) ||
      (c.username && c.username.toLowerCase().includes(search.toLowerCase())) ||
      c.telegramId.includes(search)
  );

  const totalSpentAll = customers.reduce((acc, c) => acc + c.totalSpentVnd, 0);

  return (
    <AdminShell
      title="Khách hàng"
      subtitle="Danh sách người dùng tương tác qua Bot Telegram (Mock UI)"
    >
      <div className="space-y-6">
        {/* Top Demo State Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Sparkles className="w-4 h-4 text-brand-600" />
            <span className="font-semibold text-slate-800">Bộ giả lập trạng thái UI:</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('NORMAL')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'NORMAL'
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Dữ liệu mẫu ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('LOADING')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'LOADING'
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Tải
            </button>
            <button
              type="button"
              onClick={() => setViewMode('EMPTY')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'EMPTY'
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Trống
            </button>
            <button
              type="button"
              onClick={() => setViewMode('ERROR')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'ERROR'
                  ? 'bg-rose-600 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Lỗi
            </button>
          </div>
        </div>

        {/* Note banner */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          {dataMode === 'LOCAL_REAL_READ' ? (
            <div>
              <strong className="text-slate-800">Trạng thái kết nối API Khách hàng:</strong>{' '}
              Chưa có endpoint API khách hàng (<code>WAITING_FOR_CODEX_SDK</code>). Để bảo mật thông tin định danh người dùng Telegram (PII), hệ thống không tự ý phát tán dữ liệu khách hàng khi chưa có hợp đồng kiểm soát quyền riêng tư.
            </div>
          ) : (
            <div>
              <strong>Lưu ý bảo mật (Demo Mode):</strong> Màn hình khách hàng chỉ hiển thị dữ liệu giả định để phục vụ thiết kế giao diện. Không kết nối tài khoản người dùng thật, không lưu trữ thông tin cá nhân (PII) trên máy khách.
            </div>
          )}
        </div>

        {/* Customer Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-subtle">
            <span className="text-xs text-slate-500 font-medium uppercase tracking-wider">
              Tổng số khách hàng
            </span>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {customers.length} người dùng
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Đã tương tác lệnh /start</p>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-subtle">
            <span className="text-xs text-slate-500 font-medium uppercase tracking-wider">
              Tổng giá trị chi tiêu
            </span>
            <div className="text-2xl font-bold text-brand-700 mt-1">
              {formatCurrencyVnd(totalSpentAll)}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Doanh thu tích luỹ từ khách quen</p>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-subtle">
            <span className="text-xs text-slate-500 font-medium uppercase tracking-wider">
              Đơn hàng trung bình
            </span>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              4.6 đơn / khách
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Tỷ lệ mua lại cao</p>
          </div>
        </div>

        {viewMode === 'LOADING' ? (
          <LoadingSkeletonTable rows={5} />
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Lỗi tải danh sách khách hàng"
            message="Không thể kết nối đến cơ sở dữ liệu khách hàng. Vui lòng thử lại."
            onRetry={() => setViewMode('NORMAL')}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa có khách hàng"
            description="Chưa có tài khoản Telegram nào gửi lệnh đến bot bán hàng."
            actionText="Nạp danh sách mẫu"
            onAction={() => setViewMode('NORMAL')}
          />
        ) : (
          <div className="space-y-4">
            {/* Search */}
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên, @username hoặc Telegram ID..."
                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:border-brand-500 shadow-subtle transition-colors"
              />
            </div>

            {/* Customers Table */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th scope="col" className="py-3 px-4">Tên khách hàng</th>
                      <th scope="col" className="py-3 px-4">Telegram Handle</th>
                      <th scope="col" className="py-3 px-4">Telegram ID</th>
                      <th scope="col" className="py-3 px-4 text-center">Số đơn</th>
                      <th scope="col" className="py-3 px-4">Tổng chi tiêu</th>
                      <th scope="col" className="py-3 px-4">Lần mua gần nhất</th>
                      <th scope="col" className="py-3 px-4">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCustomers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {c.customerLabel}
                        </td>
                        <td className="py-3.5 px-4 text-brand-700 font-medium whitespace-nowrap">
                          {c.username ? `@${c.username}` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                          {c.telegramId}
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-800 whitespace-nowrap">
                          {c.totalOrders}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrencyVnd(c.totalSpentVnd)}
                        </td>
                        <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                          {formatShortDateTimeVi(c.lastOrderAt)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              c.status === 'ACTIVE'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {c.status === 'ACTIVE' ? 'Hoạt động' : 'Mới'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}

