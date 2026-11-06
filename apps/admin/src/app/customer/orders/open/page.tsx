'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, PackageCheck, Send, ShieldCheck } from 'lucide-react';
import { CustomerHeader } from '@/components/customer/CustomerHeader';
import { CustomerErrorState } from '@/components/customer/CustomerErrorState';
import {
  CustomerApiError,
  fetchCustomerSession,
  redeemCustomerLink,
} from '@/lib/customer/client';

export default function CustomerOrderOpenPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [hasExtracted, setHasExtracted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  // Extract fragment once on mount, then strip it from URL immediately
  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      const hash = window.location.hash;
      let extractedToken: string | null = null;

      if (hash) {
        // e.g. #token=AbCdEf123...
        const prefix = '#token=';
        if (hash.startsWith(prefix)) {
          extractedToken = hash.substring(prefix.length).trim();
        } else {
          const params = new URLSearchParams(hash.replace(/^#/, ''));
          extractedToken = params.get('token');
        }

        // Wipe fragment immediately from address bar and browser history
        window.history.replaceState(null, '', window.location.pathname);
      }

      if (extractedToken && extractedToken.length > 0) {
        setToken(extractedToken);
      }
    } catch {
      // In case of any browser history restriction
    } finally {
      setHasExtracted(true);
    }
  }, []);

  const handleOpenOrder = async () => {
    if (!token || loading) return;

    setLoading(true);
    setErrorCode(null);

    try {
      // 1. Fetch pre-session CSRF token
      const csrfToken = await fetchCustomerSession();

      // 2. Redeem single-use token with CSRF token
      const { redirectPath } = await redeemCustomerLink(token, csrfToken);

      // 3. Clear token from memory state before navigation
      setToken(null);

      // 4. Navigate to order detail via server-sanctioned redirectPath
      router.replace(redirectPath);
    } catch (err: unknown) {
      if (err instanceof CustomerApiError) {
        setErrorCode(err.code);
      } else {
        setErrorCode('SERVICE_UNAVAILABLE');
      }
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col antialiased text-slate-800">
      <CustomerHeader />

      <main className="flex-1 max-w-lg w-full mx-auto p-4 sm:p-6 flex flex-col justify-center">
        {!hasExtracted ? (
          // Initial reading state (instant)
          <div className="flex items-center justify-center p-12">
            <Loader2 className="w-6 h-6 animate-spin text-brand-500" />
          </div>
        ) : errorCode ? (
          // Error State
          <CustomerErrorState
            code={errorCode}
            onRetry={token && errorCode !== 'LINK_EXPIRED' ? handleOpenOrder : undefined}
          />
        ) : !token ? (
          // No token provided in fragment
          <CustomerErrorState
            code="LINK_EXPIRED"
            customTitle="Không tìm thấy liên kết đơn hàng"
            customDescription="Liên kết mở đơn không hợp lệ hoặc đã bị xóa. Vui lòng quay lại Telegram, chọn Đơn hàng của bạn và bấm Mở đơn."
          />
        ) : (
          // Ready to open confirmation screen
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-6 sm:p-8 space-y-6 text-center animate-fade-in">
            {/* Visual Icon */}
            <div className="w-16 h-16 mx-auto rounded-2xl bg-brand-50 border border-brand-100 flex items-center justify-center text-brand-600 shadow-xs">
              <PackageCheck className="w-8 h-8" />
            </div>

            {/* Title & Explainer */}
            <div className="space-y-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Xác nhận mở đơn hàng
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-sm mx-auto">
                Bấm vào nút bên dưới để mở giao diện chi tiết đơn hàng và tải tệp sản phẩm trên trình duyệt của bạn.
              </p>
            </div>

            {/* Privacy & Safety badge */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200 text-[11px] text-slate-500 mx-auto">
              <ShieldCheck className="w-3.5 h-3.5 text-brand-600" />
              <span>Kết nối bảo mật trực tiếp từ SumiStore</span>
            </div>

            {/* Action Buttons */}
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleOpenOrder}
                disabled={loading}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white font-bold text-sm transition-all shadow-sm shadow-brand-500/25 disabled:opacity-60 disabled:cursor-not-allowed select-none active:scale-[0.99]"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang mở đơn...</span>
                  </>
                ) : (
                  <>
                    <span>Mở đơn hàng</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    if (window.history.length > 1) {
                      window.history.back();
                    } else {
                      window.location.href = 'https://t.me';
                    }
                  }
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <Send className="w-3.5 h-3.5 text-slate-400" />
                <span>Quay lại Telegram</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
