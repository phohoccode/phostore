'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Link2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Send,
  Loader2,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { TelegramLinkCard } from '@/components/customer-auth/telegram-link-card';
import {
  fetchCustomerConnections,
  type CustomerConnectionsData,
} from '@/lib/customer-dashboard-client';

const PROVIDER_NAMES: Record<string, { title: string; desc: string }> = {
  SUPABASE: {
    title: 'Email & Mật khẩu',
    desc: 'Xác thực tài khoản qua email và mật khẩu an toàn.',
  },
  GOOGLE: {
    title: 'Tài khoản Google',
    desc: 'Đăng nhập nhanh một chạm sử dụng Google OAuth.',
  },
  TELEGRAM_OIDC: {
    title: 'Telegram OIDC',
    desc: 'Xác thực đăng nhập web thông qua cổng Telegram OIDC.',
  },
  TELEGRAM_BOT: {
    title: 'Telegram Bot PhoStore',
    desc: 'Đồng bộ hóa đơn hàng trực tiếp với bot quản trị Telegram.',
  },
};

export default function AccountConnectionsPage() {
  const [connections, setConnections] = useState<CustomerConnectionsData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadConnections = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchCustomerConnections();
      setConnections(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải trạng thái liên kết. Vui lòng thử lại sau.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadConnections();
  }, []);

  return (
    <AccountShell
      title="Liên kết tài khoản"
      description="Xem trạng thái kết nối các phương thức đăng nhập và đồng bộ hóa đơn hàng Telegram."
    >
      <div className="space-y-6">
        {/* Provider List Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Phương thức định danh & Xác thực
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Các cổng đăng nhập đã được liên kết với mã khách hàng của bạn.
              </p>
            </div>
            <button
              type="button"
              onClick={loadConnections}
              disabled={isLoading}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-50 transition"
            >
              <RotateCcw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>

          <div className="mt-5">
            {isLoading ? (
              <div className="divide-y divide-slate-100 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <div className="h-4 w-36 rounded bg-slate-200" />
                        <div className="h-5 w-24 rounded-full bg-slate-200" />
                      </div>
                      <div className="h-3 w-64 rounded bg-slate-200" />
                    </div>
                    <div className="h-4 w-28 rounded bg-slate-200 self-end sm:self-center" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={loadConnections}
                  className="inline-flex items-center gap-1 font-semibold text-amber-900 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Thử lại</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {connections?.items.map((item) => {
                  const meta = PROVIDER_NAMES[item.provider] || {
                    title: item.provider,
                    desc: 'Phương thức xác thực hệ thống.',
                  };

                  return (
                    <div
                      key={item.provider}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-slate-900">{meta.title}</h4>
                          {item.linked ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="h-3 w-3" />
                              Đã kết nối
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 border border-slate-200">
                              <XCircle className="h-3 w-3 text-slate-400" />
                              Chưa liên kết
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">{meta.desc}</p>
                      </div>

                      <div className="self-end sm:self-center">
                        {item.linked ? (
                          <span className="text-xs font-semibold text-emerald-600">
                            Hoạt động bình thường
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Không khả dụng</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Telegram Link Card (Two-sided Challenge) */}
        <div>
          <TelegramLinkCard />
        </div>
      </div>
    </AccountShell>
  );
}
